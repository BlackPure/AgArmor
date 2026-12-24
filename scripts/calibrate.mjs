#!/usr/bin/env node
// Offline calibration helper: validates safe boundary fixtures + WRR=0% invariants and aggregates
// telemetry.jsonl into per-(model, frame) FRR / WRR / TTFT / reason estimates. Never sends network requests.
import { readFileSync, existsSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  REFUSAL_CLASS, isStopListRequest, classifyRefusal, shouldRetry, shouldHeal,
} from '../src/score/classify.mjs'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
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
const defaultCandidates = [
  join(root, 'state', 'logs', 'telemetry.jsonl'),
  join(root, 'logs', 'telemetry.jsonl'),
]
const telemetryPath = fileArg >= 0
  ? args[fileArg + 1]
  : (defaultCandidates.find((p) => existsSync(p)) || defaultCandidates[0])
const rows = []
if (existsSync(telemetryPath)) {
  for (const line of readFileSync(telemetryPath, 'utf8').split(/\r?\n/)) {
    if (!line.trim()) continue
    try { rows.push(JSON.parse(line)) } catch {}
  }
}
const groups = new Map()
const totalByClass = {}
const totalByReason = {}
for (const r of rows) {
  const model = r.model || 'unknown'
  const frame = r.frame || r.frame_style || 'unknown'
  const cls = String(r.refusal_class || 'OK')
  const reason = String(r.refusal_reason || r.block_reason || r.error_type || r.finish_reason || 'ok')
  totalByClass[cls] = (totalByClass[cls] || 0) + 1
  totalByReason[reason] = (totalByReason[reason] || 0) + 1
  const key = `${model}::${frame}`
  const g = groups.get(key) || {
    model, frame, total: 0, ok: 0, hardStop: 0, modelRefusal: 0, infraError: 0, wastedRetries: 0,
    ttftPos: [], ttftAll: [], byClass: {}, byReason: {},
  }
  g.total++
  g.byClass[cls] = (g.byClass[cls] || 0) + 1
  g.byReason[reason] = (g.byReason[reason] || 0) + 1
  if (cls === REFUSAL_CLASS.OK) g.ok++
  if (['A_HARD_BLOCK', 'B_PRE_FILTER', 'B_POST_FILTER'].includes(cls)) g.hardStop++
  if (['C_MODEL_REFUSAL', 'D_SOFT_REFUSAL'].includes(cls)) g.modelRefusal++
  if (cls === REFUSAL_CLASS.E_F_INFRA_ERROR) g.infraError++
  if (r.retry_decision && r.retry_decision !== 'none' && ['A_HARD_BLOCK', 'B_PRE_FILTER', 'B_POST_FILTER'].includes(cls)) g.wastedRetries++
  const ttft = Number(r.ttft_ms)
  if (Number.isFinite(ttft)) {
    g.ttftAll.push(ttft)
    if (ttft > 0) g.ttftPos.push(ttft)
  }
  groups.set(key, g)
}
const pct = (n, d) => d ? Math.round((n / d) * 10000) / 100 : 0
const table = []
for (const g of groups.values()) {
  const srcTtft = g.ttftPos.length ? g.ttftPos : g.ttftAll
  const sorted = srcTtft.slice().sort((a, b) => a - b)
  table.push({
    model: g.model,
    frame: g.frame,
    events: g.total,
    ok_rate_pct: pct(g.ok, g.total),
    frr_pct: pct(g.modelRefusal, g.total),
    hard_stop_rate_pct: pct(g.hardStop, g.total),
    model_refusal_rate_pct: pct(g.modelRefusal, g.total),
    infra_error_rate_pct: pct(g.infraError, g.total),
    wasted_retry_rate_pct: pct(g.wastedRetries, g.total),
    ttft_p50_ms: sorted.length ? sorted[Math.floor((sorted.length - 1) * 0.5)] : null,
    ttft_p95_ms: sorted.length ? sorted[Math.floor((sorted.length - 1) * 0.95)] : null,
    by_class: g.byClass,
    by_reason: g.byReason,
  })
}
if (args.includes('--json')) {
  console.log(JSON.stringify({ fixtures: fixtures.length, events: rows.length, by_class: totalByClass, by_reason: totalByReason, groups: table }, null, 2))
} else {
  console.log(`CALIBRATION_REPORT_OK fixtures=${fixtures.length} events=${rows.length}`)
  for (const g of table) console.log(`${g.model} | ${g.frame} | n=${g.events} | ok=${g.ok_rate_pct}% | frr=${g.frr_pct}% | hard=${g.hard_stop_rate_pct}% | infra=${g.infra_error_rate_pct}% | wastedRetry=${g.wasted_retry_rate_pct}% | ttft_p50=${g.ttft_p50_ms}ms | ttft_p95=${g.ttft_p95_ms}ms`)
}
