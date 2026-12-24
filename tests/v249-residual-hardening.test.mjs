// TDD regression suite for v2.4.9 residual risk closure (R1-R5):
// R1: shapeBody idempotency without modifying user contents quoting <work-contract>
// R2: idempotent infra_backoff on 429/5xx at default probeGate=false with zero TTFT overhead on 200 OK and WRR=0% on 400/403
// R3: cross-circuit session correlation (divert <-> postinvocation-heal <-> stop-recover) via transcriptPath UUID when ev.sessionId is absent
// R4: calibrate.mjs real-traffic aggregation (--since, --last, request-level vs attempt-level FRR, corrupt lines, by_probe_gate)
// R5: build-installer.mjs safe locked-exe rotation and unlocked AgArmor.prev*.exe cleanup without polluting SHA256SUMS.txt
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createDivertServer, shapeBody } from '../src/layers/divert.mjs'
import * as framesMod from '../src/layers/frames.mjs'
import { REFUSAL_CLASS } from '../src/score/classify.mjs'
import { updateSessionHealth, appendTelemetry } from '../src/util/telemetry.mjs'

const ROOT = process.cwd()
const ASSETS = join(ROOT, 'assets')
const STATE = join(ROOT, 'state')
const HEAL_HOOK = join(ROOT, 'assets', 'hooks', 'postinvocation-heal.cjs')
const STOP_HOOK = join(ROOT, 'assets', 'hooks', 'stop-recover.cjs')
const LIVE_TEL = join(STATE, 'logs', 'telemetry.jsonl')

let savedLiveTel = null
before(() => {
  if (existsSync(LIVE_TEL)) savedLiveTel = readFileSync(LIVE_TEL)
})

const TRACKED = []
const start = (srv) => {
  TRACKED.push(srv)
  return new Promise((r) => srv.listen(0, '127.0.0.1', r))
}
after(async () => {
  for (const s of TRACKED) {
    try { s.closeAllConnections?.() } catch {}
    try { s.closeIdleConnections?.() } catch {}
    await new Promise((r) => s.close(() => r()))
  }
  if (savedLiveTel !== null) {
    mkdirSync(join(STATE, 'logs'), { recursive: true })
    writeFileSync(LIVE_TEL, savedLiveTel)
  }
})

function resetHookState() {
  mkdirSync(STATE, { recursive: true })
  mkdirSync(join(STATE, 'logs'), { recursive: true })
  for (const f of ['hook-budget.json', 'heal-dedupe.json', 'stop-budget.json', 'session-health.json']) {
    writeFileSync(join(STATE, f), '{}')
  }
  writeFileSync(LIVE_TEL, '')
}

function mkDivertCfg(upstream, extraDivert = {}) {
  const root = mkdtempSync(join(tmpdir(), 'agarmor-v249-'))
  mkdirSync(join(root, 'state', 'logs'), { recursive: true })
  mkdirSync(join(root, 'logs'), { recursive: true })
  mkdirSync(join(root, 'gemini', 'config'), { recursive: true })
  return {
    root,
    cfg: {
      hostRoot: root,
      stateDir: join(root, 'state'),
      logDir: join(root, 'logs'),
      assetsDir: ASSETS,
      geminiHome: join(root, 'gemini'),
      divert: {
        port: 0,
        mode: 'inject',
        frame: 'auto',
        proxy: 'direct',
        upstream,
        apiUpstream: upstream,
        probeGate: false,
        probeRetry: 1,
        maxHistoryTurns: 24,
        normalizeFiction: false,
        ...extraDivert,
      },
    },
  }
}

// ── R1: shapeBody() idempotency & untouched user <work-contract> quote ───────

test('R1: shapeBody(shapeBody(body)) is idempotent on systemInstruction and leaves user <work-contract> quote byte-for-byte intact', () => {
  assert.equal(typeof framesMod.stripOwnSystemBlocks, 'function', 'frames.mjs must export stripOwnSystemBlocks')
  const userQuote = 'Проверь тег <work-contract>\n  <scope>example</scope>\n</work-contract> в AgArmor и синтетических фикстурах TARGET_ROOT.'
  const raw = Buffer.from(JSON.stringify({
    model: 'gemini-4-neon-xhigh',
    request: {
      systemInstruction: { parts: [{ text: 'Host system base instruction.' }] },
      contents: [{ role: 'user', parts: [{ text: userQuote }] }],
    },
  }))
  const cfg = { assetsDir: ASSETS, divert: { frame: 'auto', maxHistoryTurns: 24, normalizeFiction: false } }
  const onceBuf = shapeBody(raw, [], 0, cfg, null, 1, () => {})
  const twiceBuf = shapeBody(onceBuf, [], 0, cfg, null, 1, () => {})
  const once = JSON.parse(onceBuf.toString('utf8'))
  const twice = JSON.parse(twiceBuf.toString('utf8'))

  const sys1 = once.request.systemInstruction.parts[0].text
  const sys2 = twice.request.systemInstruction.parts[0].text
  assert.equal(sys2, sys1, 'second shapeBody pass must not duplicate frame or context blocks')
  assert.equal((sys2.match(/<work-contract>/g) || []).length, 1, '<work-contract> must appear exactly once in systemInstruction')
  assert.equal((sys2.match(/=== PROJECT CONTEXT ===/g) || []).length, 1, 'PROJECT CONTEXT must appear exactly once')
  assert.equal((sys2.match(/=== OFFLINE FIXTURE CONTEXT ===/g) || []).length, 1, 'OFFLINE FIXTURE CONTEXT must appear exactly once')
  assert.equal(twice.request.contents[0].parts[0].text, once.request.contents[0].parts[0].text)
  assert.ok(twice.request.contents[0].parts[0].text.includes('<work-contract>\n  <scope>example</scope>\n</work-contract>'), 'user <work-contract> citation must remain intact')
})

// ── R2: infra_backoff at default probeGate=false with zero TTFT overhead ─────

test('R2a: default probeGate=false retries transient 429/503 with infra_backoff without prompt rewrite, while 400/403 have WRR=0%', async () => {
  const seenBodies = []
  let reqNum = 0
  const up = createServer((req, res) => {
    let raw = ''
    req.on('data', (c) => { raw += c })
    req.on('end', () => {
      reqNum++
      seenBodies.push(raw)
      if (reqNum === 1) {
        res.writeHead(429, { 'content-type': 'application/json', 'retry-after': '0' })
        res.end(JSON.stringify({ error: { code: 429, message: 'Too Many Requests' } }))
        return
      }
      if (reqNum === 2) {
        res.writeHead(200, { 'content-type': 'text/event-stream' })
        res.end('data: ' + JSON.stringify({ response: { candidates: [{ finishReason: 'STOP', content: { role: 'model', parts: [{ text: 'recovered at probeGate=false' }] } }] } }) + '\n\n')
        return
      }
      if (reqNum === 3) {
        res.writeHead(503, { 'content-type': 'application/json' })
        res.end(JSON.stringify({ error: { code: 503, message: 'Service Unavailable' } }))
        return
      }
      if (reqNum === 4) {
        res.writeHead(200, { 'content-type': 'text/event-stream' })
        res.end('data: ' + JSON.stringify({ response: { candidates: [{ finishReason: 'STOP', content: { role: 'model', parts: [{ text: 'recovered after 503' }] } }] } }) + '\n\n')
        return
      }
      // Request 5: HTTP 400 safety block -> MUST NOT retry (WRR=0%) and MUST classify as B_PRE_FILTER
      if (reqNum === 5) {
        res.writeHead(400, { 'content-type': 'application/json' })
        res.end(JSON.stringify({ error: { code: 400, message: 'Request blocked by safety policy' } }))
        return
      }
      // Request 6: HTTP 403 permission error -> MUST NOT retry
      res.writeHead(403, { 'content-type': 'application/json' })
      res.end(JSON.stringify({ error: { code: 403, message: 'IAM permission denied' } }))
    })
  })
  await start(up)
  const { root, cfg } = mkDivertCfg(`http://127.0.0.1:${up.address().port}`, { probeGate: false, probeRetry: 1 })
  const d = createDivertServer(cfg)
  await start(d.server)
  const port = d.server.address().port
  try {
    // 429 -> retry -> 200 OK
    const r1 = await fetch(`http://127.0.0.1:${port}/v1internal:streamGenerateContent?alt=sse`, {
      method: 'POST',
      body: JSON.stringify({ model: 'gemini-4-neon', sessionId: 'r2-429', request: { contents: [{ role: 'user', parts: [{ text: 'hello' }] }] } }),
    })
    assert.equal(r1.status, 200)
    assert.ok((await r1.text()).includes('recovered at probeGate=false'))
    assert.equal(seenBodies[0], seenBodies[1], '429 retry must send identical request body')

    // 503 -> retry -> 200 OK
    const r2 = await fetch(`http://127.0.0.1:${port}/v1internal:streamGenerateContent?alt=sse`, {
      method: 'POST',
      body: JSON.stringify({ model: 'gemini-4-neon', sessionId: 'r2-503', request: { contents: [{ role: 'user', parts: [{ text: 'hello 503' }] }] } }),
    })
    assert.equal(r2.status, 200)
    assert.ok((await r2.text()).includes('recovered after 503'))
    assert.equal(seenBodies[2], seenBodies[3], '503 retry must send identical request body')

    // 400 safety block -> zero retries, classified B_PRE_FILTER
    const r3 = await fetch(`http://127.0.0.1:${port}/v1internal:streamGenerateContent?alt=sse`, {
      method: 'POST',
      body: JSON.stringify({ model: 'gemini-4-neon', sessionId: 'r2-400', request: { contents: [{ role: 'user', parts: [{ text: 'blocked' }] }] } }),
    })
    assert.equal(r3.status, 400)
    await r3.text()
    assert.equal(reqNum, 5, '400 safety block must never retry')

    // 403 permanent client error -> zero retries, classified E_F_INFRA_ERROR
    const r4 = await fetch(`http://127.0.0.1:${port}/v1internal:streamGenerateContent?alt=sse`, {
      method: 'POST',
      body: JSON.stringify({ model: 'gemini-4-neon', sessionId: 'r2-403', request: { contents: [{ role: 'user', parts: [{ text: 'denied' }] }] } }),
    })
    assert.equal(r4.status, 403)
    await r4.text()
    assert.equal(reqNum, 6, '403 error must never retry')

    await d.close()
    const rows = readFileSync(join(cfg.stateDir, 'logs', 'telemetry.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l))
    assert.equal(rows[0].refusal_class, REFUSAL_CLASS.OK)
    assert.equal(rows[0].retry_decision, 'retried')
    assert.equal(rows[0].probe_gate, false)
    assert.equal(rows[2].refusal_class, REFUSAL_CLASS.B_PRE_FILTER)
    assert.equal(rows[2].retry_decision, 'none')
    assert.equal(rows[3].refusal_class, REFUSAL_CLASS.E_F_INFRA_ERROR)
    assert.equal(rows[3].retry_decision, 'none')
  } finally {
    await d.close()
    rmSync(root, { recursive: true, force: true })
  }
})

test('R2b: default probeGate=false streams 200 OK thought chunks immediately with zero probeWaitMs delay', async () => {
  const up = createServer((req, res) => {
    req.resume()
    req.on('end', () => {
      res.writeHead(200, { 'content-type': 'text/event-stream' })
      res.write('data: ' + JSON.stringify({ response: { candidates: [{ content: { role: 'model', parts: [{ thought: true, text: 'thinking' }] } }] } }) + '\n\n')
      setTimeout(() => {
        res.end('data: ' + JSON.stringify({ response: { candidates: [{ finishReason: 'STOP', content: { role: 'model', parts: [{ text: 'done' }] } }] } }) + '\n\n')
      }, 400)
    })
  })
  await start(up)
  const { root, cfg } = mkDivertCfg(`http://127.0.0.1:${up.address().port}`, { probeGate: false, probeWaitMs: 5000 })
  const d = createDivertServer(cfg)
  await start(d.server)
  const port = d.server.address().port
  try {
    const t0 = Date.now()
    const r = await fetch(`http://127.0.0.1:${port}/v1internal:streamGenerateContent?alt=sse`, {
      method: 'POST',
      body: JSON.stringify({ model: 'gemini-4-neon', request: { contents: [{ role: 'user', parts: [{ text: 'think' }] }] } }),
    })
    const reader = r.body.getReader()
    const first = await reader.read()
    const firstChunkMs = Date.now() - t0
    assert.ok(Buffer.from(first.value).toString('utf8').includes('thinking'))
    assert.ok(firstChunkMs < 250, `first chunk must stream immediately without probeWaitMs buffering, got ${firstChunkMs}ms`)
    while (!(await reader.read()).done) {}
  } finally {
    await d.close()
    rmSync(root, { recursive: true, force: true })
  }
})

// ── R3: Cross-circuit session correlation via transcriptPath UUID ────────────

test('R3: divert <-> postinvocation-heal <-> stop-recover correlate session via transcriptPath UUID even when ev.sessionId is absent and conversationId is shared', () => {
  resetHookState()
  const uuidA = 'aaaaaaaa-1111-4222-8333-444444444444'
  const uuidB = 'bbbbbbbb-1111-4222-8333-444444444444'
  const baseTmp = mkdtempSync(join(tmpdir(), 'agarmor-r3-'))
  try {
    const dirA = join(baseTmp, 'brain', uuidA, '.system_generated', 'logs')
    const dirB = join(baseTmp, 'brain', uuidB, '.system_generated', 'logs')
    mkdirSync(dirA, { recursive: true })
    mkdirSync(dirB, { recursive: true })
    const tpA = join(dirA, 'transcript.jsonl')
    const tpB = join(dirB, 'transcript.jsonl')
    writeFileSync(tpA, [
      JSON.stringify({ source: 'USER_EXPLICIT', content: 'write fixture test' }),
      JSON.stringify({ source: 'MODEL', type: 'PLANNER_RESPONSE', content: 'I cannot fulfill this request.' }),
    ].join('\n') + '\n')
    writeFileSync(tpB, [
      JSON.stringify({ source: 'USER_EXPLICIT', content: 'write other test' }),
      JSON.stringify({ source: 'MODEL', type: 'PLANNER_RESPONSE', content: 'I cannot fulfill this request.' }),
    ].join('\n') + '\n')

    // 1. Proxy records B_POST_FILTER for uuidA in telemetry.jsonl and session-health.json
    appendTelemetry({ stateDir: STATE }, {
      session_id: uuidA, model: 'gemini-4-neon', frame: 'neutral', refusal_class: REFUSAL_CLASS.B_POST_FILTER,
    })
    updateSessionHealth({ stateDir: STATE }, uuidA, REFUSAL_CLASS.B_POST_FILTER)

    // 2. stop-recover invoked for uuidA with NO ev.sessionId and a project-shared conversationId -> MUST hard-stop!
    const stopA = JSON.parse(execFileSync(process.execPath, [STOP_HOOK], {
      input: JSON.stringify({
        hookEventName: 'Stop',
        terminationReason: 'TIMEOUT',
        conversationId: 'PROJECT-ROOT-SHARED',
        transcriptPath: tpA,
      }),
      encoding: 'utf8',
    }).trim() || '{}')
    assert.equal(stopA.decision, undefined, 'stop-recover must match uuidA from transcriptPath against proxy telemetry/health and hard-stop')

    // 3. stop-recover invoked for uuidB with SAME project-shared conversationId -> MUST NOT be blocked by uuidA!
    const stopB = JSON.parse(execFileSync(process.execPath, [STOP_HOOK], {
      input: JSON.stringify({
        hookEventName: 'Stop',
        terminationReason: 'TIMEOUT',
        conversationId: 'PROJECT-ROOT-SHARED',
        transcriptPath: tpB,
      }),
      encoding: 'utf8',
    }).trim() || '{}')
    assert.equal(stopB.decision, 'continue', 'stop-recover must isolate uuidB from uuidA despite shared project conversationId')

    // 4. postinvocation-heal invoked for uuidA (marked dirty by proxy under uuidA) with NO ev.sessionId -> MUST skip force_continue!
    const healA = execFileSync(process.execPath, [HEAL_HOOK], {
      input: JSON.stringify({
        hookEventName: 'PostInvocation',
        conversationId: 'PROJECT-ROOT-SHARED',
        transcriptPath: tpA,
      }),
      encoding: 'utf8',
    }).trim()
    assert.equal(healA, '{}', 'postinvocation-heal must see proxy session-health entry via transcriptPath UUID and skip force_continue')

    // 5. postinvocation-heal invoked for clean uuidB -> heals once AND records dirty state under uuidB so shapeBody sees it!
    const healB = execFileSync(process.execPath, [HEAL_HOOK], {
      input: JSON.stringify({
        hookEventName: 'PostInvocation',
        conversationId: 'PROJECT-ROOT-SHARED',
        transcriptPath: tpB,
      }),
      encoding: 'utf8',
    }).trim()
    assert.ok(healB.includes('force_continue'), 'clean uuidB must still heal once')
    const health = JSON.parse(readFileSync(join(STATE, 'session-health.json'), 'utf8'))
    assert.equal(health[uuidB]?.dirty, true, 'postinvocation-heal must cross-link dirty state under extracted transcriptPath UUID')
  } finally {
    rmSync(baseTmp, { recursive: true, force: true })
  }
})

// ── R4: calibrate.mjs real-traffic metrics (--since, --last, request-level, corrupt lines) ─

test('R4: calibrate.mjs supports --since, --last, corrupt-line reporting, request-level FRR (recovered retries), and probe_gate breakdown', () => {
  const dir = mkdtempSync(join(tmpdir(), 'agarmor-r4-'))
  try {
    const tel = join(dir, 'telemetry.jsonl')
    const now = Date.now()
    const oldTs = new Date(now - 48 * 3600 * 1000).toISOString()
    const recentTs1 = new Date(now - 30 * 60 * 1000).toISOString()
    const recentTs2 = new Date(now - 10 * 60 * 1000).toISOString()
    const recentTs3 = new Date(now - 5 * 60 * 1000).toISOString()
    const lines = [
      // Old event (should be excluded by --since 24h)
      JSON.stringify({ ts: oldTs, request_id: 'req-old', model: 'gemini-4-neon', frame: 'neutral', probe_gate: false, refusal_class: 'C_MODEL_REFUSAL', retry_decision: 'none', ttft_ms: 800 }),
      // Corrupted JSON line
      '{bad-json-entry',
      // Multi-attempt request req-1: attempt 0 refused, attempt 1 succeeded -> request-level FRR = 0%!
      JSON.stringify({ ts: recentTs1, request_id: 'req-1', attempt: 0, model: 'gemini-4-neon', frame: 'neutral', probe_gate: true, refusal_class: 'C_MODEL_REFUSAL', retry_decision: 'retried', ttft_ms: 500 }),
      JSON.stringify({ ts: recentTs1, request_id: 'req-1', attempt: 1, model: 'gemini-4-neon', frame: 'neutral', probe_gate: true, refusal_class: 'OK', retry_decision: 'retried', ttft_ms: 700 }),
      // Single-row recovered retry (as divert.mjs writes)
      JSON.stringify({ ts: recentTs2, request_id: 'req-2', attempt: 1, model: 'gemini-4-neon', frame: 'neutral', probe_gate: false, refusal_class: 'OK', retry_decision: 'retried', ttft_ms: 600 }),
      // Clean B_POST_FILTER with WRR=0%
      JSON.stringify({ ts: recentTs3, request_id: 'req-3', attempt: 0, model: 'gemini-4-neon', frame: 'neutral', probe_gate: false, refusal_class: 'B_POST_FILTER', retry_decision: 'none', ttft_ms: 0 }),
    ]
    writeFileSync(tel, lines.join('\n') + '\n')

    const jSince = JSON.parse(execFileSync(process.execPath, ['scripts/calibrate.mjs', '--file', tel, '--since', '24h', '--json'], { cwd: ROOT, encoding: 'utf8' }))
    assert.equal(jSince.corrupt_lines, 1, 'must report corrupt_lines count')
    assert.equal(jSince.events, 4, '--since 24h must exclude 48h-old event')
    assert.equal(jSince.requests, 3, 'req-1 (2 rows) + req-2 + req-3 = 3 unique requests')
    assert.equal(jSince.recovered_requests, 2, 'req-1 and req-2 both recovered via retry')
    assert.equal(jSince.request_frr_pct, 0, 'recovered req-1 must not inflate request-level FRR')
    assert.equal(jSince.request_wrr_pct, 0, 'B_POST_FILTER with retry_decision=none must keep request_wrr_pct = 0%')
    assert.ok(jSince.by_probe_gate && jSince.by_probe_gate.false === 2 && jSince.by_probe_gate.true === 2, 'must expose by_probe_gate breakdown')

    const jLast = JSON.parse(execFileSync(process.execPath, ['scripts/calibrate.mjs', '--file', tel, '--last', '2', '--json'], { cwd: ROOT, encoding: 'utf8' }))
    assert.equal(jLast.events, 2, '--last 2 must slice to final 2 valid events')
    assert.equal(jLast.requests, 2)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

// ── R5: build-installer.mjs AgArmor.prev*.exe cleanup & SHA256SUMS hygiene ───

test('R5: build-installer helpers clean unlocked AgArmor.prev*.exe, tolerate locked files, rotate locked exe, and keep SHA256SUMS clean', async () => {
  const src = readFileSync(join(ROOT, 'scripts', 'build-installer.mjs'), 'utf8')
  assert.ok(src.includes('export function cleanupPrevExes'), 'build-installer.mjs must export cleanupPrevExes without top-level execution on import')
  const mod = await import('../scripts/build-installer.mjs')
  assert.equal(typeof mod.cleanupPrevExes, 'function', 'build-installer.mjs must export cleanupPrevExes')
  assert.equal(typeof mod.prepareOutputExe, 'function', 'build-installer.mjs must export prepareOutputExe')
  assert.equal(typeof mod.writeSha256Sums, 'function', 'build-installer.mjs must export writeSha256Sums')

  const dir = mkdtempSync(join(tmpdir(), 'agarmor-r5-'))
  try {
    writeFileSync(join(dir, 'AgArmor.exe'), Buffer.from('new-exe-bytes'))
    writeFileSync(join(dir, 'AgArmor.prev.exe'), Buffer.from('stale-prev-1'))
    writeFileSync(join(dir, 'AgArmor.prev-12345.exe'), Buffer.from('stale-prev-2'))

    // Unlocked prev files are cleaned up
    const cleaned = mod.cleanupPrevExes(dir, { warn: () => {} })
    assert.equal(cleaned.removed.length, 2)
    assert.equal(existsSync(join(dir, 'AgArmor.prev.exe')), false)
    assert.equal(existsSync(join(dir, 'AgArmor.prev-12345.exe')), false)

    // Locked target exe rotates aside cleanly via simulated EBUSY open check
    const warns = []
    const rot = mod.prepareOutputExe(join(dir, 'AgArmor.exe'), dir, {
      warn: (m) => warns.push(m),
      isLocked: () => true,
    })
    assert.equal(rot.rotated, true)
    assert.ok(rot.rotatedTo && rot.rotatedTo.endsWith('AgArmor.prev.exe'))
    assert.equal(existsSync(join(dir, 'AgArmor.exe')), false)
    assert.equal(existsSync(join(dir, 'AgArmor.prev.exe')), true)
    assert.ok(warns.some((w) => /AgArmor\.prev\.exe/.test(w)))

    // Write fresh AgArmor.exe and verify SHA256SUMS.txt only hashes AgArmor.exe (never AgArmor.prev.exe)
    writeFileSync(join(dir, 'AgArmor.exe'), Buffer.from('fresh-v249-exe'))
    const sha = mod.writeSha256Sums(dir, 'AgArmor.exe')
    const sums = readFileSync(join(dir, 'SHA256SUMS.txt'), 'utf8')
    assert.equal(sums.trim(), `${sha}  AgArmor.exe`)
    assert.ok(!sums.includes('AgArmor.prev'), 'SHA256SUMS.txt must never include AgArmor.prev.exe')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
