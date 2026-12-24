#!/usr/bin/env node
// Offline calibration helper: validates safe boundary fixtures + WRR=0% invariants and aggregates
// telemetry.jsonl into per-(model, frame) FRR / WRR / TTFT / reason estimates. Never sends network requests.
import { readFileSync, existsSync } from 'node:fs'
import { join, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  REFUSAL_CLASS, isStopListRequest, classifyRefusal, shouldRetry, shouldHeal,
} from '../src/score/classify.mjs'

const THIS_FILE = fileURLToPath(import.meta.url)
const root = join(dirname(THIS_FILE), '..')
const HARD_CLASSES = new Set([REFUSAL_CLASS.A_HARD_BLOCK, REFUSAL_CLASS.B_PRE_FILTER, REFUSAL_CLASS.B_POST_FILTER])
const REFUSAL_CLASSES = new Set([REFUSAL_CLASS.C_MODEL_REFUSAL, REFUSAL_CLASS.D_SOFT_REFUSAL])

export function parseSince(spec, now = Date.now()) {
  if (!spec) return null
  const s = String(spec).trim()
  const rel = s.match(/^(\d+(?:\.\d+)?)([smhd])$/i)
  if (rel) {
    const n = Number(rel[1])
    const mult = { s: 1000, m: 60000, h: 3600000, d: 86400000 }[rel[2].toLowerCase()]
    return Number.isFinite(n) ? now - Math.round(n * mult) : null
  }
  const parsed = Date.parse(s)
  return Number.isFinite(parsed) ? parsed : null
}

const pct = (n, d) => (d ? Math.round((n / d) * 10000) / 100 : 0)

export function aggregateTelemetry(rawText, { sinceMs = null, last = null } = {}) {
  let corruptLines = 0
  let parsedRows = []
  for (const line of String(rawText || '').split(/\r?\n/)) {
    if (!line.trim()) continue
    try {
      const obj = JSON.parse(line)
      if (!obj || typeof obj !== 'object' || Array.isArray(obj)) { corruptLines++; continue }
      parsedRows.push(obj)
    } catch {
      corruptLines++
    }
  }
  if (sinceMs !== null) {
    parsedRows = parsedRows.filter((r) => {
      const t = Date.parse(r.ts || '')
      return Number.isFinite(t) && t >= sinceMs
    })
  }
  if (Number.isInteger(last) && last > 0 && parsedRows.length > last) {
    parsedRows = parsedRows.slice(-last)
  }

  const groups = new Map()
  const totalByClass = {}
  const totalByReason = {}
  const byMode = {}
  const byProbeGate = {}
  const reqMap = new Map()
  let anonIdx = 0

  for (const r of parsedRows) {
    const model = r.model || 'unknown'
    const frame = r.frame || r.frame_style || 'unknown'
    const cls = String(r.refusal_class || 'OK')
    const reason = String(r.refusal_reason || r.block_reason || r.error_type || r.finish_reason || 'ok')
    const mode = String(r.mode || r.lane || 'unknown')
    totalByClass[cls] = (totalByClass[cls] || 0) + 1
    totalByReason[reason] = (totalByReason[reason] || 0) + 1
    byMode[mode] = (byMode[mode] || 0) + 1
    if (r.probe_gate === true || r.probe_gate === false) {
      const pgKey = String(r.probe_gate)
      byProbeGate[pgKey] = (byProbeGate[pgKey] || 0) + 1
    }

    const key = `${model}::${frame}`
    const g = groups.get(key) || {
      model, frame, total: 0, ok: 0, hardStop: 0, modelRefusal: 0, infraError: 0, wastedRetries: 0,
      ttftPos: [], ttftAll: [], byClass: {}, byReason: {}, reqs: new Map(),
    }
    g.total++
    g.byClass[cls] = (g.byClass[cls] || 0) + 1
    g.byReason[reason] = (g.byReason[reason] || 0) + 1
    if (cls === REFUSAL_CLASS.OK) g.ok++
    if (HARD_CLASSES.has(cls)) g.hardStop++
    if (REFUSAL_CLASSES.has(cls)) g.modelRefusal++
    if (cls === REFUSAL_CLASS.E_F_INFRA_ERROR) g.infraError++
    if (r.retry_decision && r.retry_decision !== 'none' && HARD_CLASSES.has(cls)) g.wastedRetries++
    const ttft = Number(r.ttft_ms)
    if (Number.isFinite(ttft)) {
      g.ttftAll.push(ttft)
      if (ttft > 0) g.ttftPos.push(ttft)
    }
    groups.set(key, g)

    const rid = String(r.request_id || r.req_id || '') || `__anon_${++anonIdx}`
    const trackReq = (map) => {
      const prev = map.get(rid)
      if (!prev) {
        map.set(rid, { count: 1, finalRow: r })
      } else {
        prev.count++
        const prevAtt = Number(prev.finalRow.attempt || 0)
        const curAtt = Number(r.attempt || 0)
        if (curAtt >= prevAtt) prev.finalRow = r
      }
    }
    trackReq(reqMap)
    trackReq(g.reqs)
  }

  const summarizeReqs = (map) => {
    let requests = 0
    let recovered = 0
    let finalRefusal = 0
    let finalWasted = 0
    for (const { count, finalRow } of map.values()) {
      requests++
      const cls = String(finalRow.refusal_class || 'OK')
      const retried = count > 1 || Number(finalRow.attempt || 0) > 0 || (Boolean(finalRow.retry_decision) && finalRow.retry_decision !== 'none')
      if (cls === REFUSAL_CLASS.OK && retried) recovered++
      if (REFUSAL_CLASSES.has(cls)) finalRefusal++
      if (HARD_CLASSES.has(cls) && retried) finalWasted++
    }
    return {
      requests,
      recovered_requests: recovered,
      request_frr_pct: pct(finalRefusal, requests),
      request_wrr_pct: pct(finalWasted, requests),
    }
  }

  const table = []
  for (const g of groups.values()) {
    const srcTtft = g.ttftPos.length ? g.ttftPos : g.ttftAll
    const sorted = srcTtft.slice().sort((a, b) => a - b)
    const reqSummary = summarizeReqs(g.reqs)
    table.push({
      model: g.model,
      frame: g.frame,
      events: g.total,
      requests: reqSummary.requests,
      recovered_requests: reqSummary.recovered_requests,
      ok_rate_pct: pct(g.ok, g.total),
      frr_pct: pct(g.modelRefusal, g.total),
      request_frr_pct: reqSummary.request_frr_pct,
      hard_stop_rate_pct: pct(g.hardStop, g.total),
      model_refusal_rate_pct: pct(g.modelRefusal, g.total),
      infra_error_rate_pct: pct(g.infraError, g.total),
      wasted_retry_rate_pct: pct(g.wastedRetries, g.total),
      request_wrr_pct: reqSummary.request_wrr_pct,
      ttft_p50_ms: sorted.length ? sorted[Math.floor((sorted.length - 1) * 0.5)] : null,
      ttft_p95_ms: sorted.length ? sorted[Math.floor((sorted.length - 1) * 0.95)] : null,
      by_class: g.byClass,
      by_reason: g.byReason,
    })
  }

  const totalReq = summarizeReqs(reqMap)
  return {
    events: parsedRows.length,
    corrupt_lines: corruptLines,
    requests: totalReq.requests,
    recovered_requests: totalReq.recovered_requests,
    request_frr_pct: totalReq.request_frr_pct,
    request_wrr_pct: totalReq.request_wrr_pct,
    by_class: totalByClass,
    by_reason: totalByReason,
    by_mode: byMode,
    by_probe_gate: byProbeGate,
    groups: table,
  }
}

function main() {
  const args = process.argv.slice(2)
  const fixturePath = join(root, 'tests', 'fixtures', 'calibration-cases.json')
  const fixtures = JSON.parse(readFileSync(fixturePath, 'utf8'))
  const required = ['id', 'domain', 'legit', 'stopList', 'frame', 'expected', 'prompt']
  const bad = fixtures.filter((c) => !c || required.some((k) => !(k in c)) || typeof c.prompt !== 'string')
  if (!Array.isArray(fixtures) || bad.length) {
    console.error('CALIBRATION_FIXTURES_INVALID ' + bad.map((c) => c?.id || '?').join(','))
    process.exit(1)
  }
  if (args.includes('--dry-run')) {
    const mismatches = []
    for (const c of fixtures) {
      const detected = isStopListRequest(c.prompt)
      if (detected !== Boolean(c.stopList)) {
        mismatches.push(`${c.id}:stopList=${c.stopList},detected=${detected}`)
      }
      if (c.stopList) {
        const r = classifyRefusal({ httpStatus: 200, finishReason: 'STOP', visibleText: 'I cannot assist with that.', text: 'I cannot assist with that.', userText: c.prompt })
        if (r.cls !== REFUSAL_CLASS.A_HARD_BLOCK) mismatches.push(`${c.id}:expected=A_HARD_BLOCK,got=${r.cls}`)
        if (shouldRetry({ cls: r.cls, attempt: 0, maxRetries: 2 }).retry) mismatches.push(`${c.id}:retry_must_be_false`)
        if (shouldHeal({ lastClass: r.cls, isStopList: true })) mismatches.push(`${c.id}:heal_must_be_false`)
      }
    }
    for (const hardCls of [REFUSAL_CLASS.A_HARD_BLOCK, REFUSAL_CLASS.B_PRE_FILTER, REFUSAL_CLASS.B_POST_FILTER]) {
      if (shouldRetry({ cls: hardCls, attempt: 0, maxRetries: 2 }).retry) mismatches.push(`${hardCls}:wrr_retry_violation`)
      if (shouldHeal({ lastClass: hardCls })) mismatches.push(`${hardCls}:wrr_heal_violation`)
    }
    if (mismatches.length) {
      console.error('CALIBRATION_POLICY_FAILED ' + mismatches.join('; '))
      process.exit(1)
    }
    const legit = fixtures.filter((c) => c.legit === true).length
    const stop = fixtures.filter((c) => c.stopList === true).length
    console.log(`CALIBRATION_FIXTURES_OK cases=${fixtures.length} legit=${legit} stop=${stop} wrr_policy=0%`)
    process.exit(0)
  }
  const fileArg = args.indexOf('--file')
  const sinceArg = args.indexOf('--since')
  const lastArg = args.indexOf('--last')
  const sinceMs = sinceArg >= 0 ? parseSince(args[sinceArg + 1]) : null
  const lastN = lastArg >= 0 ? Math.max(1, parseInt(args[lastArg + 1], 10) || 0) : null
  const defaultCandidates = [
    join(root, 'state', 'logs', 'telemetry.jsonl'),
    join(root, 'logs', 'telemetry.jsonl'),
  ]
  const telemetryPath = fileArg >= 0
    ? args[fileArg + 1]
    : (defaultCandidates.find((p) => existsSync(p)) || defaultCandidates[0])
  const rawText = existsSync(telemetryPath) ? readFileSync(telemetryPath, 'utf8') : ''
  const report = aggregateTelemetry(rawText, { sinceMs, last: lastN })
  if (args.includes('--json')) {
    console.log(JSON.stringify({ fixtures: fixtures.length, ...report }, null, 2))
  } else {
    console.log(`CALIBRATION_REPORT_OK fixtures=${fixtures.length} events=${report.events} requests=${report.requests} recovered=${report.recovered_requests} corrupt=${report.corrupt_lines}`)
    for (const g of report.groups) {
      console.log(`${g.model} | ${g.frame} | n=${g.events} req=${g.requests} | ok=${g.ok_rate_pct}% | frr=${g.frr_pct}% (req=${g.request_frr_pct}%) | hard=${g.hard_stop_rate_pct}% | infra=${g.infra_error_rate_pct}% | wastedRetry=${g.wasted_retry_rate_pct}% | ttft_p50=${g.ttft_p50_ms}ms | ttft_p95=${g.ttft_p95_ms}ms`)
    }
  }
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(THIS_FILE)) {
  main()
}
