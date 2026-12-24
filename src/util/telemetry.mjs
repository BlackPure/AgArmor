// Structured local telemetry for refusal diagnosis (state/logs/telemetry.jsonl).
import { appendFileSync, mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { randomBytes } from 'node:crypto'
import { shouldResetSession } from '../score/classify.mjs'

export function newRequestId() {
  return 'req-' + randomBytes(6).toString('hex')
}

export function appendTelemetry(cfg, record) {
  try {
    const logDir = cfg?.logDir
    if (!logDir) return
    mkdirSync(logDir, { recursive: true })
    const file = join(logDir, 'telemetry.jsonl')
    try { if (statSync(file).size > 10 * 1024 * 1024) renameSync(file, file + '.old') } catch {}
    const rid = record.request_id || record.req_id || newRequestId()
    const row = {
      ts: new Date().toISOString(),
      req_id: rid,
      request_id: rid,
      session_id: record.session_id || '',
      model: record.model || '',
      mode: record.mode || '',
      lane: record.lane || record.mode || '',
      frame_style: record.frame_style || '',
      frame: record.frame || record.frame_style || '',
      attempt: Number(record.attempt) || 0,
      http_status: Number(record.http_status) || 0,
      ttft_ms: Math.max(0, Math.round(Number(record.ttft_ms) || 0)),
      duration_ms: Math.max(0, Math.round(Number(record.duration_ms) || 0)),
      output_tokens: Math.max(0, Math.round(Number(record.output_tokens) || 0)),
      thought_chars: Math.max(0, Math.round(Number(record.thought_chars) || 0)),
      text_chars: Math.max(0, Math.round(Number(record.text_chars) || 0)),
      finish_reason: String(record.finish_reason || ''),
      block_reason: String(record.block_reason || ''),
      error_type: String(record.error_type || ''),
      refusal_class: String(record.refusal_class || 'OK'),
      scorer_verdict: String(record.scorer_verdict || ''),
      retry_decision: String(record.retry_decision || 'none'),
      session_action: String(record.session_action || 'keep'),
      action: String(record.action || 'deliver'),
      history_stripped: Math.max(0, Number(record.history_stripped) || 0),
      session_reset: Boolean(record.session_reset),
      text_snippet: String(record.text_snippet || '').replace(/\s+/g, ' ').slice(0, 180),
    }
    appendFileSync(file, JSON.stringify(row) + '\n', 'utf8')
  } catch { /* logging must never break proxying */ }
}

export function updateSessionHealth(cfg, sessionId, cls, at = Date.now()) {
  if (!sessionId || !cfg?.logDir) return
  try {
    const stateDir = cfg.stateDir || dirname(cfg.logDir)
    mkdirSync(stateDir, { recursive: true })
    const file = join(stateDir, 'session-health.json')
    let store = {}
    try { store = JSON.parse(readFileSync(file, 'utf8') || '{}') || {} } catch {}
    store[sessionId] = { lastClass: cls, dirty: shouldResetSession({ cls }), at }
    const keys = Object.keys(store)
    if (keys.length > 200) {
      keys.sort((a, b) => Number(store[b]?.at || 0) - Number(store[a]?.at || 0))
      for (const k of keys.slice(200)) delete store[k]
    }
    writeFileSync(file, JSON.stringify(store, null, 2), 'utf8')
  } catch { /* best effort */ }
}
