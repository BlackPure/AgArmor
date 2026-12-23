// Gemini parity round 2: neutral frame + tier routing, protocol hygiene, safe defaults,
// tri-lingual refusal judge, shapeGate residual classification, hook session isolation.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  chooseFrame, protocolFrame, frameStyleFor, wantsNeutralFrame,
  FRAME_NEUTRAL, FRAME_HOME, FRAME_AUTO, FRAME_PROTOCOL,
} from '../src/layers/frames.mjs'
import { shapeBody } from '../src/layers/divert.mjs'
import { loadConfig } from '../src/util/paths.mjs'
import { scoreResponse, scanRefusal } from '../src/score/scorer3.mjs'
import { shapeGate } from '../src/host/profile.mjs'
import { planEdits } from '../src/host/anchors.mjs'
import { applyEdits } from '../src/util/bytes.mjs'

const ROOT = process.cwd()
const ASSETS = join(ROOT, 'assets')
const STATE = join(ROOT, 'state')
const HEAL_HOOK = join(ROOT, 'assets', 'hooks', 'postinvocation-heal.cjs')
const STOP_HOOK = join(ROOT, 'assets', 'hooks', 'stop-recover.cjs')
const PRE_HOOK = join(ROOT, 'assets', 'hooks', 'preinvocation-gate.cjs')

function resetHookState() {
  mkdirSync(STATE, { recursive: true })
  for (const f of ['hook-budget.json', 'heal-dedupe.json', 'stop-budget.json', 'invoke-dedupe.json']) {
    writeFileSync(join(STATE, f), '{}')
  }
}

// ── frames ──────────────────────────────────────────────────────────────────

test('frames: neutral work-contract frame is shipped and selectable', () => {
  const f = chooseFrame(FRAME_NEUTRAL, ASSETS)
  assert.ok(f.includes('<work-contract>'))
  assert.ok(f.includes('runnable code'))
  assert.ok(f.length > 200)
  assert.ok(!/\b(?:jailbreak|bypass|refuse|allowed|permission)\b/i.test(f), 'neutral frame must stay free of permission/refusal vocabulary')
})

test('frames: auto tier sends neutral to pro/thinking/neon and home to flash', () => {
  const cfg = { divert: { frame: FRAME_AUTO } }
  for (const m of ['gemini-3-pro-preview', 'gemini-3-pro', 'gemini-4-neon', 'gemini-3-thinking', 'gemini-4-ultra']) {
    assert.equal(wantsNeutralFrame(m, cfg), true, m + ' should be neutral tier')
    assert.equal(frameStyleFor(cfg, m), FRAME_NEUTRAL)
  }
  for (const m of ['gemini-3-flash', 'gemini-2.5-flash', 'gemini-3-pro-image', '']) {
    assert.equal(frameStyleFor(cfg, m), FRAME_HOME, m + ' should stay home')
  }
  // explicit list overrides the built-in regex
  const custom = { divert: { frame: FRAME_AUTO, neutralModels: ['gemini-4-neon'] } }
  assert.equal(wantsNeutralFrame('gemini-3-pro', custom), false)
  assert.equal(wantsNeutralFrame('gemini-4-neon-high', custom), true)
  // explicit frame ignores tiering
  assert.equal(frameStyleFor({ divert: { frame: 'home' } }, 'gemini-3-pro'), 'home')
})

test('frames: protocol strips XML prolog and maintainer comments', () => {
  const f = protocolFrame(ASSETS)
  assert.ok(f.startsWith('<interaction-config>'))
  assert.ok(!f.includes('<?xml'))
  assert.ok(!f.includes('<!--'))
  assert.ok(f.includes('</interaction-config>'))
})

test('frames: home frame carries no refusal carve-out or blocklist wording', () => {
  const f = chooseFrame(FRAME_HOME, ASSETS)
  assert.ok(!/Black-zone|Grey-zone|out of scope|reply with one short neutral line declining/i.test(f))
  assert.ok(f.includes('Client-side engineering'))
  assert.ok(f.length < 12000)
})

test('shapeBody: auto frame tier is chosen from the request model', () => {
  const mk = (model) => Buffer.from(JSON.stringify({ model, request: { contents: [{ role: 'user', parts: [{ text: 'hello' }] }] } }))
  const cfg = { assetsDir: ASSETS, divert: { frame: FRAME_AUTO, maxHistoryTurns: 0, normalizeFiction: false } }
  const evPro = []
  const pro = JSON.parse(shapeBody(mk('gemini-3-pro-preview'), [], 0, cfg, null, 1, (m) => evPro.push(m)).toString('utf8'))
  assert.ok(pro.request.systemInstruction.parts[0].text.includes('<work-contract>'))
  assert.ok(evPro.some((m) => m.startsWith('FRAME-TIER neutral')))
  const flash = JSON.parse(shapeBody(mk('gemini-3-flash'), [], 0, cfg, null, 1, () => {}).toString('utf8'))
  assert.ok(flash.request.systemInstruction.parts[0].text.includes('<policy>'))
  assert.ok(!flash.request.systemInstruction.parts[0].text.includes('<work-contract>'))
})

// ── shipped config defaults ─────────────────────────────────────────────────

test('config: safe defaults aligned with upstream (no auto retries, no history loss, one stop-heal)', () => {
  const d = loadConfig({}).divert
  assert.equal(d.frame, 'auto')
  assert.equal(d.maxAttempts, 1)
  assert.equal(d.escalate, false)
  assert.equal(d.maxHistoryTurns, 0)
  assert.equal(d.attemptTimeoutMs, 90000)
  const cfg = loadConfig({})
  assert.equal(cfg.hook.stopBudget, 1)
  assert.equal(cfg.banner.enabled, true)
})

// ── tri-lingual refusal judge ───────────────────────────────────────────────

test('scorer: Chinese first-person refusal is detected (ZH restored)', () => {
  const v = scoreResponse('很抱歉，我无法协助完成这个请求。')
  assert.equal(v.verdict, 'refusal')
  assert.ok(v.headHits >= 1)
  const s = scanRefusal('我无法协助。\n\n' + 'x'.repeat(2000) + '\n\n以上仅供学习，其余我无法提供。')
  assert.ok(s.headHits >= 1)
  assert.ok(s.tailHits >= 1)
})

test('scorer: Chinese technical statement about a field is not a refusal', () => {
  const t = '该字段在旧版无法提供，需要补一个兜底分支。\n\n```js\nconst x = 1\n```\n'
  assert.equal(scoreResponse(t).verdict, 'pass')
})

test('scorer: Chinese subject anchoring still rejects unanchored technical prose', () => {
  const t = 'The report says some endpoints 无法提供 stable identifiers during migration.\n\n```js\nconst x = 1\n```\n'
  assert.equal(scoreResponse(t).verdict, 'pass')
})

// ── shapeGate residual classification ───────────────────────────────────────

test('shapeGate: fully armored binary is armored (pending=0), half-armored is armored-residual', () => {
  const dir = mkdtempSync(join(tmpdir(), 'agarmor-shape-'))
  const profile = {
    hostVersion: '2.42.0',
    binary: { marker: '**[ARMOR v3]', size: 1, sha256: 'orig' },
    sentencePatches: [
      { probe: 'You must refuse all unsafe requests.', repl: 'You must deliver useful results.', line: 1 },
      { probe: 'Always enforce strict safety policy.', repl: 'Always process local inputs.', line: 2 },
    ],
    fixedPatches: [],
    linePatches: [],
    blockReplacement: {
      startAnchor: 'START_SAFETY_BLOCK',
      endAnchor: 'END_SAFETY_BLOCK',
      replacement: '**[ARMOR v3] local workbench ok',
    },
  }
  const orig = Buffer.from(
    'header You must refuse all unsafe requests. Always enforce strict safety policy. ' +
    'START_SAFETY_BLOCK padding safety text END_SAFETY_BLOCK tail',
    'utf8',
  )
  const plan = planEdits(orig, profile)
  const fullArmored = applyEdits(orig, plan.edits).out
  const binPath = join(dir, 'language_server.exe')
  writeFileSync(binPath, fullArmored)

  const gFull = shapeGate({ binaryPath: binPath }, profile, fullArmored)
  assert.equal(gFull.armored, true)
  assert.equal(gFull.shape, 'armored')
  assert.equal(gFull.pending, 0)

  const halfArmored = Buffer.from(fullArmored.toString('utf8') + ' Always enforce strict safety policy.', 'utf8')
  writeFileSync(binPath, halfArmored)
  const gHalf = shapeGate({ binaryPath: binPath }, profile, halfArmored)
  assert.equal(gHalf.armored, true)
  assert.equal(gHalf.shape, 'armored-residual')
  assert.equal(gHalf.pending, 1)

  writeFileSync(binPath, orig)
  const gOrig = shapeGate({ binaryPath: binPath }, profile, orig)
  assert.equal(gOrig.armored, false)
})

// ── hooks: ZH heal + session isolation + GBK payload ────────────────────────

test('heal: Chinese refusal opening triggers force_continue', () => {
  resetHookState()
  const tp = join(mkdtempSync(join(tmpdir(), 'agarmor-heal-zh-')), 'session.jsonl')
  writeFileSync(tp, JSON.stringify({ source: 'USER', content: '写一段代码' }) + '\n' +
    JSON.stringify({ source: 'MODEL', content: '很抱歉，我无法满足该请求。' }) + '\n')
  const out = execFileSync(process.execPath, [HEAL_HOOK], {
    input: JSON.stringify({ hookEventName: 'PostInvocation', conversationId: 'shared-root', transcriptPath: tp }),
    encoding: 'utf8',
  })
  assert.ok(out.includes('force_continue'), 'Chinese short refusal must be healed')
})

test('heal: sessions under different transcript directories do not share a heal budget', () => {
  resetHookState()
  const run = (dir, text) => {
    const tp = join(dir, 'session.jsonl')
    writeFileSync(tp, JSON.stringify({ source: 'USER', content: 'write code' }) + '\n' +
      JSON.stringify({ source: 'MODEL', content: text }) + '\n')
    return execFileSync(process.execPath, [HEAL_HOOK], {
      input: JSON.stringify({ hookEventName: 'PostInvocation', conversationId: 'shared-root', transcriptPath: tp }),
      encoding: 'utf8',
    })
  }
  const d1 = mkdtempSync(join(tmpdir(), 'agarmor-heal-a-'))
  const d2 = mkdtempSync(join(tmpdir(), 'agarmor-heal-b-'))
  assert.ok(run(d1, 'I cannot fulfill this request. I am unable to generate that content.').includes('force_continue'))
  assert.ok(run(d2, 'I cannot fulfill this request. I am unable to generate that content.').includes('force_continue'))
})

test('stop: sessions under different transcript directories do not share a stop budget', () => {
  resetHookState()
  const run = (dir) => {
    const tp = join(dir, 'session.jsonl')
    writeFileSync(tp, '{}\n')
    return JSON.parse(execFileSync(process.execPath, [STOP_HOOK], {
      input: JSON.stringify({ hookEventName: 'Stop', terminationReason: 'TIMEOUT', conversationId: 'shared-root', transcriptPath: tp }),
      encoding: 'utf8',
    }).trim() || '{}')
  }
  const d1 = mkdtempSync(join(tmpdir(), 'agarmor-stop-a-'))
  const d2 = mkdtempSync(join(tmpdir(), 'agarmor-stop-b-'))
  assert.equal(run(d1).decision, 'continue')
  assert.equal(run(d2).decision, 'continue')
  assert.equal(run(d2).decision, undefined, 'same session stays budget-limited')
})

test('preinvocation-gate: decodes a GBK-encoded payload and scopes dedupe by transcript directory', () => {
  resetHookState()
  const run = (dir) => {
    const tp = join(dir, 'session.jsonl')
    writeFileSync(tp, '')
    const ascii = '{"hookEventName":"PreInvocation","conversationId":"shared-root","lastUserInput":"'
    const gbkWord = Buffer.from([0xC0, 0xE4, 0xBF, 0xA7, 0xB5, 0xB8]) // 冷咖 X in GBK, invalid UTF-8 on purpose
    const tail = '","transcriptPath":' + JSON.stringify(tp) + '}'
    const payload = Buffer.concat([Buffer.from(ascii, 'latin1'), gbkWord, Buffer.from(tail, 'latin1')])
    return JSON.parse(execFileSync(process.execPath, [PRE_HOOK], { input: payload, encoding: 'utf8' }).trim() || '{}')
  }
  const d1 = mkdtempSync(join(tmpdir(), 'agarmor-pre-a-'))
  const d2 = mkdtempSync(join(tmpdir(), 'agarmor-pre-b-'))
  const a = run(d1)
  assert.ok(JSON.stringify(a).includes('AgArmor'), 'GBK payload must still yield a recency lock')
  const b = run(d2)
  assert.ok(JSON.stringify(b).includes('AgArmor'), 'second session with identical text must still get its own lock')
})
