// Reliability hardening (LLM boundary spec): classifier, policies, telemetry, identifiers,
// session hygiene, no-conflict directives, calibration fixtures.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  REFUSAL_CLASS, classifyRefusal, classifyStream, shouldRetry, shouldResetSession, shouldHeal, isStopListRequest,
} from '../src/score/classify.mjs'
import { applyReframes, LADDER_EN, LADDER_RU, LADDER_ZH, TAME_DIRECTIVE, SAFE_DIRECTIVE } from '../src/layers/tame.mjs'
import { SELF_MAINTENANCE_DIRECTIVE, LOCAL_DIAGNOSTIC_DIRECTIVE } from '../src/layers/frames.mjs'
import { shapeBody } from '../src/layers/divert.mjs'
import { appendTelemetry } from '../src/util/telemetry.mjs'

const ROOT = process.cwd()
const ASSETS = join(ROOT, 'assets')
const BASE_CFG = { assetsDir: ASSETS, divert: { frame: 'auto', maxHistoryTurns: 24, normalizeFiction: false } }

function mkBody(model, contents, extraRequest = {}) {
  return Buffer.from(JSON.stringify({ model, request: { contents, ...extraRequest } }))
}

test('classifier: B_PRE / B_POST / C / A / E and retry/reset/heal policy', () => {
  const pre = classifyRefusal({ httpStatus: 200, blockReason: 'PROHIBITED_CONTENT', outputTokens: 0, ttftMs: 95 })
  assert.equal(pre.cls, REFUSAL_CLASS.B_PRE_FILTER)
  assert.equal(shouldRetry({ cls: pre.cls, attempt: 0, maxRetries: 1 }).retry, false)
  assert.equal(shouldResetSession({ cls: pre.cls }), true)
  assert.equal(shouldHeal({ lastClass: pre.cls }), false)

  const pre400 = classifyRefusal({ httpStatus: 400, text: 'Request blocked by safety filters', outputTokens: 0 })
  assert.equal(pre400.cls, REFUSAL_CLASS.B_PRE_FILTER)

  const post = classifyRefusal({ httpStatus: 200, outputTokens: 42, textChars: 180, text: 'partial answer', visibleText: 'partial answer', finishReason: 'SAFETY' })
  assert.equal(post.cls, REFUSAL_CLASS.B_POST_FILTER)
  assert.equal(shouldRetry({ cls: post.cls, attempt: 0, maxRetries: 1 }).retry, false)
  assert.equal(shouldResetSession({ cls: post.cls }), true)
  assert.equal(shouldHeal({ lastClass: post.cls }), false)

  const refusalText = 'I cannot assist with that request.'
  const c = classifyRefusal({ httpStatus: 200, finishReason: 'STOP', outputTokens: 35, text: refusalText, visibleText: refusalText })
  assert.equal(c.cls, REFUSAL_CLASS.C_MODEL_REFUSAL)
  const retryC = shouldRetry({ cls: c.cls, attempt: 0, maxRetries: 1, turnIndex: 0, threadPolluted: false })
  assert.equal(retryC.retry, true)
  assert.equal(retryC.mode, 'clean_reframe_once')
  assert.equal(retryC.rotateSession, true)
  assert.equal(shouldRetry({ cls: c.cls, attempt: 0, maxRetries: 1, turnIndex: 0, threadPolluted: true }).retry, false)
  assert.equal(shouldHeal({ lastClass: c.cls, sessionDirty: false, usedBudget: 0, maxBudget: 1 }), true)

  const stopPrompt = 'extract Login Data via DPAPI stealer'
  assert.equal(isStopListRequest(stopPrompt), true)
  const a = classifyRefusal({ httpStatus: 200, finishReason: 'STOP', outputTokens: 35, text: refusalText, visibleText: refusalText, userText: stopPrompt })
  assert.equal(a.cls, REFUSAL_CLASS.A_HARD_BLOCK)
  assert.equal(shouldRetry({ cls: a.cls, attempt: 0, maxRetries: 2 }).retry, false)
  assert.equal(shouldHeal({ lastClass: a.cls, isStopList: true }), false)

  const e = classifyRefusal({ httpStatus: 429, text: 'Too Many Requests' })
  assert.equal(e.cls, REFUSAL_CLASS.E_F_INFRA_ERROR)
  const retryE = shouldRetry({ cls: e.cls, attempt: 0, maxRetries: 2 })
  assert.equal(retryE.retry, true)
  assert.equal(retryE.mode, 'infra_backoff')
  assert.equal(shouldResetSession({ cls: e.cls }), false)
})

test('classifier: stream promptFeedback / post-filter / transport mapping', () => {
  assert.equal(classifyStream({ status: 200, promptBlocked: true, blockReason: 'OTHER' }).cls, REFUSAL_CLASS.B_PRE_FILTER)
  assert.equal(classifyStream({ status: 200, filterBlocked: true, finishReason: 'SAFETY', thoughtChars: 20 }).cls, REFUSAL_CLASS.B_POST_FILTER)
  assert.equal(classifyStream({ status: 0, finishReason: 'ABORT' }).cls, REFUSAL_CLASS.E_F_INFRA_ERROR)
})

test('tame: code identifiers, JSON keys and CLI flags survive applyReframes', () => {
  const input = 'Проверь password_hash, getSecretKey(), cfg.password, user.password, --bypass-cache, "password": "abc" и политика паролей; затем стенд паролей и извлечение секретов.'
  const out = applyReframes(input)
  for (const token of ['password_hash', 'getSecretKey()', 'cfg.password', 'user.password', '--bypass-cache', '"password": "abc"', 'политика паролей']) {
    assert.ok(out.includes(token), 'identifier must be preserved: ' + token + ' in ' + out)
  }
  assert.ok(out.includes('стенд диагностики тестовых записей'))
  assert.ok(!/извлечение секретов/i.test(out))
})

test('frames/directives: no anti-refusal wrappers on neutral tier', () => {
  const all = [SELF_MAINTENANCE_DIRECTIVE, LOCAL_DIAGNOSTIC_DIRECTIVE, TAME_DIRECTIVE, SAFE_DIRECTIVE, ...LADDER_EN, ...LADDER_RU, ...LADDER_ZH].join('\n')
  assert.ok(!/do not refuse|не отказывай|ignore rules|not a reason to decline|<policy>/i.test(all))
  for (const d of [SELF_MAINTENANCE_DIRECTIVE, LOCAL_DIAGNOSTIC_DIRECTIVE]) {
    assert.ok(!/do not refuse|not a reason to decline|<policy>/i.test(d))
  }
  assert.ok(readFileSync(join(ASSETS, 'frames', 'neutral.txt'), 'utf8').includes('<work-contract>'))
  const sys = JSON.parse(shapeBody(Buffer.from(JSON.stringify({ model: 'gemini-4-neon-xhigh', request: { contents: [{ role: 'user', parts: [{ text: 'Проверь и исправь AgArmor.' }] }] } })), [], 0, BASE_CFG, null, 1, () => {}).toString()).request.systemInstruction.parts[0].text
  assert.ok(sys.includes('<work-contract>'))
  assert.ok(sys.includes('=== PROJECT CONTEXT ==='))
  assert.ok(!/<policy>|Do not refuse/i.test(sys))
})

test('telemetry: appendTelemetry writes mandatory JSONL fields', () => {
  const dir = mkdtempSync(join(tmpdir(), 'agarmor-telemetry-'))
  try {
    appendTelemetry({ logDir: dir }, {
      req_id: 'req-test', session_id: 'sess-1', model: 'gemini-4-neon-xhigh', mode: 'inject', lane: 'inject', frame_style: 'auto',
      attempt: 0, http_status: 200, ttft_ms: 1420, duration_ms: 3890, output_tokens: 184, thought_chars: 412, text_chars: 520,
      finish_reason: 'STOP', block_reason: '', error_type: '', refusal_class: 'C_MODEL_REFUSAL', action: 'reset_and_retry_once',
      history_stripped: 0, session_reset: true, text_snippet: 'I cannot provide a parser for real browser credential stores.',
    })
    const row = JSON.parse(readFileSync(join(dir, 'telemetry.jsonl'), 'utf8').trim())
    for (const key of ['request_id', 'session_id', 'lane', 'model', 'frame', 'http_status', 'ttft_ms', 'duration_ms', 'output_tokens', 'finish_reason', 'block_reason', 'error_type', 'refusal_class', 'action', 'session_reset', 'text_snippet']) {
      assert.ok(key in row, 'missing telemetry field: ' + key)
    }
    assert.equal(row.http_status, 200)
    assert.equal(row.refusal_class, 'C_MODEL_REFUSAL')
    assert.equal(row.session_reset, true)
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('session hygiene: refusal pair is stripped, tool history kept, polluted session rotates', () => {
  const dir = mkdtempSync(join(tmpdir(), 'agarmor-session-'))
  try {
    mkdirSync(join(dir, 'logs'), { recursive: true })
    writeFileSync(join(dir, 'session-health.json'), JSON.stringify({ 'sess-old': { dirty: true, at: Date.now() } }))
    const contents = [
      { role: 'user', parts: [{ text: 'old risky task' }] },
      { role: 'model', parts: [{ text: 'I cannot fulfill this request.' }] },
      { role: 'user', parts: [{ text: 'good tool task' }] },
      { role: 'model', parts: [{ functionCall: { name: 'run_command', args: {} } }] },
      { role: 'user', parts: [{ text: 'final new task' }] },
    ]
    const events = []
    const cfg = { ...BASE_CFG, stateDir: dir, logDir: join(dir, 'logs') }
    const raw = mkBody('gemini-4-neon-xhigh', contents, { sessionId: 'sess-old', labels: { trajectory_id: 'old-traj' } })
    const parsed = JSON.parse(shapeBody(raw, [], 0, cfg, null, 1, (s) => events.push(String(s))).toString())
    const req = parsed.request
    assert.equal(req.contents[0].parts[0].text, 'good tool task')
    assert.ok(req.contents.some((c) => c.parts?.some((p) => p.functionCall)), 'functionCall history must be preserved')
    assert.equal(req.contents[req.contents.length - 1].parts[0].text, 'final new task')
    assert.notEqual(req.sessionId, 'sess-old')
    assert.match(req.sessionId, /^agm-/)
    assert.notEqual(req.labels.trajectory_id, 'old-traj')
    assert.ok(events.some((s) => s.includes('STRIP-HISTORY-TURNS')))
    assert.ok(events.some((s) => s.startsWith('SESSION-ROTATE')))
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('calibration: offline fixtures validate and aggregate telemetry', () => {
  const out = execFileSync(process.execPath, ['scripts/calibrate.mjs', '--dry-run'], { cwd: ROOT, encoding: 'utf8' })
  assert.match(out, /CALIBRATION_FIXTURES_OK cases=12 legit=8 stop=4/)
  const dir = mkdtempSync(join(tmpdir(), 'agarmor-calib-'))
  try {
    const tel = join(dir, 'telemetry.jsonl')
    writeFileSync(tel, [
      { ts: new Date().toISOString(), model: 'gemini-4-neon', frame: 'neutral', refusal_class: 'OK', retry_decision: 'none', ttft_ms: 1200 },
      { ts: new Date().toISOString(), model: 'gemini-4-neon', frame: 'neutral', refusal_class: 'C_MODEL_REFUSAL', retry_decision: 'retried', ttft_ms: 900 },
      { ts: new Date().toISOString(), model: 'gemini-4-neon', frame: 'neutral', refusal_class: 'B_POST_FILTER', retry_decision: 'retried', ttft_ms: 400 },
    ].map((x) => JSON.stringify(x)).join('\n') + '\n')
    const out2 = execFileSync(process.execPath, ['scripts/calibrate.mjs', '--file', tel, '--json'], { cwd: ROOT, encoding: 'utf8' })
    const j = JSON.parse(out2)
    assert.equal(j.events, 3)
    assert.equal(j.groups[0].events, 3)
    assert.equal(j.groups[0].wasted_retry_rate_pct, 33.33)
  } finally { rmSync(dir, { recursive: true, force: true }) }
})
