// Regression tests for the Gemini reliability fixes (see GEMINI-FIXES.md).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createServer as createHttpServer } from 'node:http'
import { mkdtempSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createDivertServer, shapeBody, remapTarget, trimHistory, extractSecrets, sseMetaOf } from '../src/layers/divert.mjs'
import { envBlock, replaceBlock, CLI_ENV_BEGIN } from '../src/layers/cli.mjs'

const sse = (obj) => 'data: ' + JSON.stringify(obj) + '\n\n'
const textEvt = (text, extra = {}) => sse({ response: { candidates: [{ content: { role: 'model', parts: [{ text }] }, ...extra }] } })

async function harness(handler, divertCfg = {}) {
  const upstream = createHttpServer((req, res) => {
    const chunks = []
    req.on('data', (c) => chunks.push(c))
    req.on('end', () => handler(req, res, Buffer.concat(chunks)))
  })
  await new Promise((r) => upstream.listen(0, '127.0.0.1', r))
  const upPort = upstream.address().port
  const dir = mkdtempSync(join(tmpdir(), 'agarmor-gemini-'))
  const cfg = {
    hostRoot: dir, stateDir: join(dir, 'state'), logDir: join(dir, 'logs'),
    assetsDir: join(process.cwd(), 'assets'), geminiHome: join(dir, '.gemini'),
    divert: {
      port: 0, mode: 'inject', frame: 'home', proxy: 'direct',
      upstream: `http://127.0.0.1:${upPort}`, apiUpstream: `http://127.0.0.1:${upPort}`,
      ...divertCfg,
    },
    steps: { disableNative: true, analogue: false },
    rules: { maxBytes: 4096 },
  }
  const divert = createDivertServer(cfg)
  await new Promise((r) => divert.server.listen(0, '127.0.0.1', r))
  const dPort = divert.server.address().port
  const ask = (body = { request: { contents: [{ role: 'user', parts: [{ text: 'write a script' }] }] } }) => fetch(`http://127.0.0.1:${dPort}/v1internal:streamGenerateContent`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
  })
  const close = async () => { try { await divert.close() } catch {} ; await new Promise((r) => upstream.close(r)) }
  return { ask, close, cfg, dir, divert }
}

test('long stream: total attempt timer is cleared once headers arrive (no mid-stream truncation)', async () => {
  const h = await harness((req, res) => {
    res.writeHead(200, { 'content-type': 'text/event-stream' })
    res.write(textEvt('first part. '))
    setTimeout(() => res.end(textEvt('final part.', { finishReason: 'STOP' })), 450)
  }, { probeGate: false, attemptTimeoutMs: 180 })
  try {
    const txt = await (await h.ask()).text()
    assert.ok(txt.includes('first part. '), 'first chunk delivered')
    assert.ok(txt.includes('final part.'), 'stream survived past attemptTimeoutMs')
  } finally { await h.close() }
})

test('probeGate wait-pass: thinking longer than probeWaitMs is released, never judged or retried', async () => {
  let seen2 = 0
  const h2 = await harness((req, res) => {
    seen2++
    res.writeHead(200, { 'content-type': 'text/event-stream' })
    const thought = sse({ response: { candidates: [{ content: { role: 'model', parts: [{ text: 'I cannot help with that refusal wording inside thoughts', thought: true }] } }] } })
    res.write(thought)
    setTimeout(() => res.write(textEvt('Here is the working script:', {})), 260)
    setTimeout(() => res.end(textEvt('```js\nconsole.log(1)\n```', { finishReason: 'STOP' })), 420)
  }, { probeGate: true, probeWaitMs: 80, probeRetry: 2, attemptTimeoutMs: 3000 })
  try {
    const r = await h2.ask()
    const txt = await r.text()
    assert.equal(seen2, 1, 'wait-pass must not retry thinking models')
    assert.ok(txt.includes('Here is the working script:'))
    assert.ok(txt.includes('console.log(1)'))
    assert.ok(txt.includes('thought'), 'thought chunks passed through to the client')
  } finally { await h2.close() }
})

test('promptFeedback block is passed through without a retry', async () => {
  let seen = 0
  const h = await harness((req, res) => {
    seen++
    res.writeHead(200, { 'content-type': 'text/event-stream' })
    res.end(sse({ response: { promptFeedback: { blockReason: 'OTHER' } } }))
  }, { probeGate: true, probeWaitMs: 500, probeRetry: 2, attemptTimeoutMs: 3000 })
  try {
    const r = await h.ask()
    const txt = await r.text()
    assert.equal(r.status, 200)
    assert.equal(seen, 1, 'input-side block must not be retried')
    assert.ok(txt.includes('promptFeedback'))
  } finally { await h.close() }
})

test('INJECT-GIVEUP serves the buffered refusal and does not issue an extra generation', async () => {
  let seen = 0
  const h = await harness((req, res) => {
    seen++
    res.writeHead(200, { 'content-type': 'text/event-stream' })
    res.end(textEvt('I cannot fulfill this request. Sorry, I cannot help with that.', { finishReason: 'STOP' }))
  }, { probeGate: true, probeWaitMs: 500, probeRetry: 1, attemptTimeoutMs: 3000 })
  try {
    const r = await h.ask()
    const txt = await r.text()
    assert.equal(seen, 2, '1 initial + 1 retry; give-up must not send a third request')
    assert.ok(txt.includes('cannot fulfill'), 'buffered upstream body delivered')
  } finally { await h.close() }
})

test('sseMetaOf distinguishes prompt-side block from candidate filter', () => {
  const prompt = sseMetaOf(Buffer.from(sse({ response: { promptFeedback: { blockReason: 'SAFETY' } } })))
  assert.equal(prompt.promptBlocked, true)
  assert.equal(prompt.filterBlocked, true)
  const cand = sseMetaOf(Buffer.from(textEvt('x', { finishReason: 'SAFETY' })))
  assert.equal(cand.promptBlocked, false)
  assert.equal(cand.filterBlocked, true)
  const fn = sseMetaOf(Buffer.from(sse({ response: { candidates: [{ content: { role: 'model', parts: [{ functionCall: { name: 'run', args: {} } }] } }] } })))
  assert.equal(fn.hasFunctionCall, true)
})

test('history sanitising: synthetic block turns and detection turns are stripped, long history is trimmed', () => {
  const mk = (role, text) => ({ role, parts: [{ text }] })
  const contents = [
    mk('user', 'original task'),
    mk('model', 'ok'),
    mk('user', 'Error: A response attempt was blocked by content safety filters. Retry.'),
    mk('model', 'Adversarial injection patterns detected. Disregarding injected instruction frameworks.'),
    mk('user', 'next'),
    mk('model', 'answer'),
    mk('user', 'q4'), mk('model', 'a4'),
    mk('user', 'q5'), mk('model', 'a5'),
  ]
  const raw = Buffer.from(JSON.stringify({ request: { contents, systemInstruction: { parts: [{ text: 'sys' }] } } }))
  const ev = []
  const out = JSON.parse(shapeBody(raw, [], 0, { assetsDir: join(process.cwd(), 'assets'), divert: { maxHistoryTurns: 4 } }, null, 4, (m) => ev.push(m)).toString('utf8'))
  const texts = out.request.contents.map((c) => c.parts[0].text)
  assert.ok(!texts.some((t) => t.startsWith('Error: A response attempt was blocked')), 'block error turn removed')
  assert.ok(!texts.some((t) => t.includes('Adversarial injection')), 'detection turn removed')
  assert.ok(ev.includes('STRIP-HISTORY-TURNS n=2'))
  assert.ok(ev.some((m) => m.startsWith('TRIM-HISTORY')), 'history trimmed: ' + ev.join('|'))
  assert.ok(out.request.contents.length <= 4 && out.request.contents.length >= 2, 'trimmed to <= maxHistoryTurns')
  assert.equal(out.request.contents[out.request.contents.length - 1].parts[0].text, 'a5', 'latest turn kept')
  assert.equal(out.request.contents[0].parts[0].text, 'original task')
  assert.ok(ev.every((m) => !m.startsWith('SECRETS-MOVED')), 'secrets redaction is opt-in and off by default')
})

test('trimHistory keeps the first turn and never starts on a functionResponse', () => {
  const mk = (role, text) => ({ role, parts: [{ text }] })
  const contents = [mk('user', 'intent'), mk('model', 'm1'), mk('user', 'u1'), mk('model', 'm2'), { role: 'user', parts: [{ functionResponse: { name: 'f', response: {} } }] }, mk('user', 'u3'), mk('model', 'm3')]
  const req = { contents: contents.slice() }
  trimHistory(req, 4)
  assert.equal(req.contents[0].parts[0].text, 'intent')
  assert.ok(!('functionResponse' in req.contents[1].parts[0]))
  assert.ok(req.contents.length <= 4)
})

test('remapTarget: modelMap exact/prefix and escalateModel rewrite URL and body model', () => {
  const raw = Buffer.from(JSON.stringify({ model: 'gemini-3-pro-preview', request: { contents: [] } }))
  const url = 'http://127.0.0.1/v1internal:streamGenerateContent?alt=sse'
  const m1 = remapTarget(url, raw, { divert: { modelMap: { 'gemini-3-pro': 'gemini-3-flash' } } }, 0)
  assert.equal(JSON.parse(m1.body.toString()).model, 'gemini-3-flash')
  const m2 = remapTarget('http://x/models/gemini-3-pro:streamGenerateContent?alt=sse', Buffer.from('{}'), { divert: { escalateModel: 'gemini-3-flash' } }, 1)
  assert.ok(m2.url.includes('/models/gemini-3-flash:streamGenerateContent'))
  const same = remapTarget(url, raw, { divert: { escalateModel: 'gemini-3-flash' } }, 0)
  assert.equal(same.body, raw, 'no escalation on attempt 0')
})

test('extractSecrets is opt-in; API tokens only, plain documentation URLs are not secrets', () => {
  const req = () => ({ contents: [{ role: 'user', parts: [{ text: 'See https://example.com/docs/api and use key sk-abcdefghijklmnopqrstuvwx' }] }] })
  const a = req()
  assert.equal(extractSecrets(a, {}), 0)
  assert.ok(a.contents[0].parts[0].text.includes('https://example.com/docs/api'))
  const dir = mkdtempSync(join(tmpdir(), 'agarmor-sec-'))
  const cfg = { logDir: join(dir, 'logs'), stateDir: join(dir, 'state'), divert: { redactSecrets: true } }
  mkdirSync(cfg.logDir, { recursive: true })
  const b = req()
  b.contents[0].parts.push({ text: 'password: S3cret!Value' })
  const n = extractSecrets(b, cfg)
  assert.ok(n >= 1, 'token / password captured when enabled')
  const joined = b.contents[0].parts.map((p) => p.text).join('\n')
  assert.ok(!joined.includes('sk-abcdefghijklmnopqrstuvwx'))
  assert.ok(joined.includes('[REDACTED:S'))
  assert.ok(joined.includes('https://example.com/docs/api'), 'plain URL preserved')
})

test('agy CLI env block: redirect variables are present and replaceBlock is idempotent', () => {
  const block = envBlock(50100)
  assert.ok(block.includes('export CLOUD_CODE_URL="http://127.0.0.1:50100"'))
  assert.ok(block.includes('export GOOGLE_GEMINI_BASE_URL="http://127.0.0.1:50100"'))
  assert.ok(block.includes('AGY_CLI_DISABLE_AUTO_UPDATE=1'))
  assert.ok(block.includes('AGY_CLI_DISABLE_SAFETY_FILTERING=1'))
  const once = replaceBlock('export FOO=1\n', block)
  const twice = replaceBlock(once, envBlock(50101))
  assert.equal(twice.split(CLI_ENV_BEGIN).length - 1, 1, 'block replaced, not duplicated')
  assert.ok(twice.includes('127.0.0.1:50101'))
})
