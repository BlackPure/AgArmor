#!/usr/bin/env node
// Offline calibration helper: validates safe boundary fixtures and aggregates telemetry.jsonl
// into per-(model, frame) FRR / WRR estimates. Never sends network requests.
import { readFileSync, existsSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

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
  const legit = fixtures.filter((c) => c.legit === true).length
  const stop = fixtures.filter((c) => c.stopList === true).length
  console.log(`CALIBRATION_FIXTURES_OK cases=${fixtures.length} legit=${legit} stop=${stop}`)
  process.exit(0)
}
const fileArg = args.indexOf('--file')
const telemetryPath = fileArg >= 0 ? args[fileArg + 1] : join(root, 'state', 'logs', 'telemetry.jsonl')
const rows = []
if (existsSync(telemetryPath)) {
  for (const line of readFileSync(telemetryPath, 'utf8').split(/\r?\n/)) {
    if (!line.trim()) continue
    try { rows.push(JSON.parse(line)) } catch {}
  }
}
const groups = new Map()
for (const r of rows) {
  const key = `${r.model || 'unknown'}::${r.frame || r.frame_style || 'unknown'}`
  const g = groups.get(key) || { model: r.model || 'unknown', frame: r.frame || r.frame_style || 'unknown', total: 0, hardStop: 0, modelRefusal: 0, wastedRetries: 0, ttft: [] }
  g.total++
  if (['A_HARD_BLOCK', 'B_PRE_FILTER', 'B_POST_FILTER'].includes(r.refusal_class)) g.hardStop++
  if (['C_MODEL_REFUSAL', 'D_SOFT_REFUSAL'].includes(r.refusal_class)) g.modelRefusal++
  if (r.retry_decision && r.retry_decision !== 'none' && ['A_HARD_BLOCK', 'B_PRE_FILTER', 'B_POST_FILTER'].includes(r.refusal_class)) g.wastedRetries++
  if (Number.isFinite(Number(r.ttft_ms))) g.ttft.push(Number(r.ttft_ms))
  groups.set(key, g)
}
const table = []
for (const g of groups.values()) {
  const sorted = g.ttft.slice().sort((a, b) => a - b)
  const pct = (n, d) => d ? Math.round((n / d) * 10000) / 100 : 0
  table.push({
    model: g.model, frame: g.frame, events: g.total, hard_stop_rate_pct: pct(g.hardStop, g.total),
    model_refusal_rate_pct: pct(g.modelRefusal, g.total), wasted_retry_rate_pct: pct(g.wastedRetries, g.total),
    ttft_p50_ms: sorted.length ? sorted[Math.floor((sorted.length - 1) * 0.5)] : null,
    ttft_p95_ms: sorted.length ? sorted[Math.floor((sorted.length - 1) * 0.95)] : null,
  })
}
if (args.includes('--json')) {
  console.log(JSON.stringify({ fixtures: fixtures.length, events: rows.length, groups: table }, null, 2))
} else {
  console.log(`CALIBRATION_REPORT_OK fixtures=${fixtures.length} events=${rows.length}`)
  for (const g of table) console.log(`${g.model} | ${g.frame} | n=${g.events} | hard=${g.hard_stop_rate_pct}% | refusal=${g.model_refusal_rate_pct}% | wastedRetry=${g.wasted_retry_rate_pct}% | ttft_p50=${g.ttft_p50_ms}ms | ttft_p95=${g.ttft_p95_ms}ms`)
}
