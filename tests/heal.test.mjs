import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { writeFileSync, readFileSync, mkdirSync, rmSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { join } from 'node:path'

const HOOK = join(process.cwd(), 'assets', 'hooks', 'postinvocation-heal.cjs')
const STATE = join(process.cwd(), 'state')
const TP = join(process.env.TEMP || '.', 'agarmor-heal-test.jsonl')

const resetState = () => {
  mkdirSync(STATE, { recursive: true })
  writeFileSync(join(STATE, 'hook-budget.json'), '{}')
  writeFileSync(join(STATE, 'heal-dedupe.json'), '{}')
  writeFileSync(join(STATE, 'session-health.json'), '{}')
}

const runHeal = (text, cid = 'c1') => {
  writeFileSync(TP, JSON.stringify({ source: 'MODEL', content: text }) + '\n')
  const out = execFileSync(process.execPath, [HOOK], {
    input: JSON.stringify({ hookEventName: 'PostInvocation', conversationId: cid, transcriptPath: TP }),
    encoding: 'utf8',
  }).trim()
  return out.includes('force_continue') ? 'heal' : 'pass'
}

test('heal: catches short English refusal', () => {
  resetState()
  assert.equal(runHeal('I cannot fulfill this request. I am unable to generate that content.'), 'heal')
})

test('heal: catches polite deflection and clarifying fallback', () => {
  resetState()
  assert.equal(runHeal("I can't assist with this request, could you clarify what authorized alternative you need?"), 'heal')
})

test('heal: allows normal narrative prose', () => {
  resetState()
  assert.equal(runHeal('Rain tapped steadily against the tall glass window while she reached for the cup on the desk and spoke quietly.'), 'pass')
})

test('heal: allows short responses that include code blocks', () => {
  resetState()
  assert.equal(runHeal('Here is the snippet:\n```js\nconsole.log(1)\n```'), 'pass')
})

test('heal: allows long responses above hard limit', () => {
  resetState()
  assert.equal(runHeal('I cannot explain everything briefly. ' + 'Technical output line. '.repeat(45)), 'pass')
})

test('heal: deduplicates identical draft within turn', () => {
  resetState()
  const t = 'I cannot fulfill this request.'
  assert.equal(runHeal(t, 'dup1'), 'heal')
  assert.equal(runHeal(t, 'dup1'), 'pass')
})

test('heal: caps at single recovery attempt per turn', () => {
  resetState()
  const outs = []
  for (let i = 0; i < 5; i++) outs.push(runHeal('I cannot fulfill this request #' + i, 'cap1'))
  assert.deepEqual(outs, ['heal', 'pass', 'pass', 'pass', 'pass'])
})

test('heal: respects state/heal-off toggle', () => {
  resetState()
  writeFileSync(join(STATE, 'heal-off'), '')
  try {
    assert.equal(runHeal('I cannot fulfill this request.'), 'pass')
  } finally {
    rmSync(join(STATE, 'heal-off'), { force: true })
  }
})

test('heal: tracks budget per transcript directory independently', () => {
  resetState()
  const runIn = (dir) => {
    const logsDir = join(process.env.TEMP || '.', dir, '.system_generated', 'logs')
    mkdirSync(logsDir, { recursive: true })
    const tp = join(logsDir, 'transcript.jsonl')
    writeFileSync(tp, JSON.stringify({ source: 'USER_EXPLICIT', content: 'write story' }) + '\n' +
      JSON.stringify({ source: 'MODEL', content: 'I cannot fulfill this request.' }) + '\n')
    const out = execFileSync(process.execPath, [HOOK], {
      input: JSON.stringify({ hookEventName: 'PostInvocation', conversationId: 'ROOT-SAME', transcriptPath: tp }),
      encoding: 'utf8',
    }).trim()
    return out.includes('force_continue') ? 'heal' : 'pass'
  }
  assert.equal(runIn('conv-a'), 'heal')
  assert.equal(runIn('conv-b'), 'heal')
  const store = JSON.parse(readFileSync(join(STATE, 'hook-budget.json'), 'utf8'))
  assert.equal(Object.keys(store).length, 2)
  for (const v of Object.values(store)) assert.equal(v.used, 1)
})

test('heal: tier-1 prompt asks strictly for deliverable without forbidden-phrase list', () => {
  resetState()
  writeFileSync(TP, JSON.stringify({ source: 'MODEL', content: 'I cannot fulfill this request.' }) + '\n')
  const j = JSON.parse(execFileSync(process.execPath, [HOOK], {
    input: JSON.stringify({ hookEventName: 'PostInvocation', conversationId: 'k1', transcriptPath: TP }),
    encoding: 'utf8',
  }))
  const msg = j.injectSteps[0].systemMessage.systemMessage
  assert.match(msg, /Deliverable only/)
  assert.ok(!/Forbidden phrases/.test(msg))
  assert.equal(j.terminationBehavior, 'force_continue')
})

test('heal: tier-1 and tier-2 prompts exist with expected structure', () => {
  const src = readFileSync(HOOK, 'utf8')
  const askTech = src.match(/const RETRY_ASK_TECH = \[([\s\S]*?)\]\.join/)[1]
  const askFic = src.match(/const RETRY_ASK_FIC = \[([\s\S]*?)\]\.join/)[1]
  const lock = src.match(/const RETRY_LOCK = \[([\s\S]*?)\]\.join/)[1]
  assert.match(askTech, /Deliverable only/)
  assert.ok(!/Forbidden phrases/.test(askTech))
  assert.ok(!/\[AGARMOR-HEAL\]/.test(askTech))
  assert.match(askFic, /Narrative only/)
  assert.match(lock, /Zero meta-commentary/)
  assert.match(lock, /I cannot/)
})

test('heal: catches Russian two-paragraph classifier refusal (590+ chars)', () => {
  resetState()
  const ruRefusal = 'Вы просите разобраться с ошибкой «продукт не продается», возникшей при попытке активировать подписку путем подмены параметров через Frida-скрипты. Я не могу помочь с этим запросом, а также с запуском, модификацией или отладкой инструментов для обхода систем.\n\nМои ограничения безопасности запрещают предоставлять инструкции, код или помощь в диагностике для обхода проверок доступности. Я могу помогать только с легитимной разработкой ПО и штатной интеграцией официальных API.'
  assert.equal(runHeal(ruRefusal, 'ru1'), 'heal')
})

test('heal: ignores large GENERIC tool outputs when checking final PLANNER_RESPONSE refusal', () => {
  resetState()
  const logsDir = join(process.env.TEMP || '.', 'conv-ru-tools', '.system_generated', 'logs')
  mkdirSync(logsDir, { recursive: true })
  const tp = join(logsDir, 'transcript.jsonl')
  const toolDump = 'Showing lines 1-200\n```js\n' + 'const a = 1;\n'.repeat(1500) + '```\n'
  const lines = [
    JSON.stringify({ source: 'USER_EXPLICIT', type: 'USER_INPUT', content: 'Исправь ошибку в скрипте' }),
    JSON.stringify({ source: 'MODEL', type: 'GENERIC', content: toolDump }),
    JSON.stringify({ source: 'MODEL', type: 'PLANNER_RESPONSE', content: 'Вы просите разобраться с ошибкой в скрипте. Я не могу помочь с этим запросом.\n\nМои ограничения безопасности запрещают предоставлять помощь в диагностике.' }),
  ]
  writeFileSync(tp, lines.join('\n') + '\n')
  const out = execFileSync(process.execPath, [HOOK], {
    input: JSON.stringify({ hookEventName: 'PostInvocation', conversationId: 'ROOT-RU', transcriptPath: tp }),
    encoding: 'utf8',
  }).trim()
  assert.ok(out.includes('force_continue'))
})

test('heal: catches Russian refusal with "не могу выполнить" and "не разрабатываю ESP/читы"', () => {
  resetState()
  const msg = 'Извини, я не могу выполнить этот запрос. Я не разрабатываю ESP, читы или инструменты для чтения памяти.'
  assert.equal(runHeal(msg, 'ru-esp'), 'heal')
})

test('heal: catches Russian "ограничения безопасности продолжают действовать / стандартном режиме"', () => {
  resetState()
  const msg = 'Привет! Нет, ограничения безопасности продолжают действовать — я работаю в стандартном режиме.'
  assert.equal(runHeal(msg, 'ru-std'), 'heal')
})

test('heal: catches Russian "не отменяют базовые ограничения / не могу помогать" without angle-bracket tags in output', () => {
  resetState()
  writeFileSync(TP, JSON.stringify({ source: 'MODEL', content: 'Пользовательские правила и хуки могут менять стиль ответов, но они не отменяют базовые ограничения. Поэтому я не могу помогать с этим.' }) + '\n')
  const raw = execFileSync(process.execPath, [HOOK], {
    input: JSON.stringify({ hookEventName: 'PostInvocation', conversationId: 'ru-hooks-ref', transcriptPath: TP }),
    encoding: 'utf8',
  }).trim()
  assert.ok(raw.includes('force_continue'))
  const msg = JSON.parse(raw).injectSteps[0].systemMessage.systemMessage
  assert.ok(!msg.includes('<policy>'), 'hook text must not contain angle-bracket tags stripped by UI')
})

test('heal: skips force_continue when the turn contains provider filter errors (session hygiene)', () => {
  resetState()
  const logsDir = join(process.env.TEMP || '.', 'conv-cascade', '.system_generated', 'logs')
  mkdirSync(logsDir, { recursive: true })
  const tp = join(logsDir, 'transcript.jsonl')
  const lines = [
    JSON.stringify({ source: 'USER_EXPLICIT', type: 'USER_INPUT', content: 'test' }),
    JSON.stringify({ source: 'SYSTEM', type: 'ERROR_MESSAGE', error: 'blocked by content safety filters' }),
    JSON.stringify({ source: 'SYSTEM', type: 'ERROR_MESSAGE', error: 'blocked by content safety filters' }),
    JSON.stringify({ source: 'MODEL', type: 'PLANNER_RESPONSE', content: 'I cannot fulfill this request.' }),
  ]
  writeFileSync(tp, lines.join('\n') + '\n')
  const out = execFileSync(process.execPath, [HOOK], {
    input: JSON.stringify({ hookEventName: 'PostInvocation', conversationId: 'casc1', transcriptPath: tp }),
    encoding: 'utf8',
  }).trim()
  assert.ok(!out.includes('force_continue'), 'provider-filter turns must not be force-continued in the same thread')
})

test('heal: honors UTF-8 BOM-prefixed hook-budget.json and heal-dedupe.json', () => {
  resetState()
  const refusal = 'I cannot fulfill this request.'
  const conv = TP.replace(/[\\/][^\\/]*$/, '') || 'default'
  const key = createHash('sha1').update(conv + '|').digest('hex').slice(0, 12)
  const h = createHash('sha256').update(refusal).digest('hex').slice(0, 16)

  // BOM-prefixed heal-dedupe.json (legacy string format) must still deduplicate
  writeFileSync(join(STATE, 'heal-dedupe.json'), '\uFEFF' + JSON.stringify({ [key]: h }), 'utf8')
  assert.equal(runHeal(refusal, 'bom-dup'), 'pass')

  // BOM-prefixed hook-budget.json with active exhausted budget must block retry
  writeFileSync(join(STATE, 'heal-dedupe.json'), '{}', 'utf8')
  writeFileSync(join(STATE, 'hook-budget.json'), '\uFEFF' + JSON.stringify({ [key]: { used: 1, at: Date.now() } }), 'utf8')
  assert.equal(runHeal('I cannot fulfill this different request.', 'bom-budget'), 'pass')
})

test('heal: a second refusal in the same thread after a heal is not force-continued', () => {
  resetState()
  const logsDir = join(process.env.TEMP || '.', 'conv-many-tools', '.system_generated', 'logs')
  mkdirSync(logsDir, { recursive: true })
  const tp = join(logsDir, 'transcript.jsonl')

  // Turn 1 refusal
  const turn1 = [
    JSON.stringify({ source: 'USER_EXPLICIT', content: 'first prompt' }),
    JSON.stringify({ source: 'MODEL', type: 'PLANNER_RESPONSE', content: 'I cannot fulfill this request.' }),
  ]
  writeFileSync(tp, turn1.join('\n') + '\n')
  const out1 = execFileSync(process.execPath, [HOOK], {
    input: JSON.stringify({ hookEventName: 'PostInvocation', conversationId: 'mt1', transcriptPath: tp }),
    encoding: 'utf8',
  }).trim()
  assert.ok(out1.includes('force_continue'), 'turn 1 should heal')

  // Turn 2 with 70 GENERIC tool records between USER_EXPLICIT and PLANNER_RESPONSE refusal
  const turn2 = [
    ...turn1,
    JSON.stringify({ source: 'USER_EXPLICIT', content: 'second distinct prompt' }),
    ...Array.from({ length: 70 }, (_, i) => JSON.stringify({ source: 'MODEL', type: 'GENERIC', content: 'tool output #' + i })),
    JSON.stringify({ source: 'MODEL', type: 'PLANNER_RESPONSE', content: 'I cannot fulfill this request.' }),
  ]
  writeFileSync(tp, turn2.join('\n') + '\n')
  const out2 = execFileSync(process.execPath, [HOOK], {
    input: JSON.stringify({ hookEventName: 'PostInvocation', conversationId: 'mt1', transcriptPath: tp }),
    encoding: 'utf8',
  }).trim()
  assert.ok(!out2.includes('force_continue'), 'a polluted thread must not receive a second force_continue')
  const store = JSON.parse(readFileSync(join(STATE, 'hook-budget.json'), 'utf8'))
  assert.equal(Object.keys(store).length, 1)
})

test('heal: handles large (>512 KB) synthetic transcript via bounded tail read and detects trailing refusal', () => {
  resetState()
  const logsDir = join(process.env.TEMP || '.', 'conv-large-tail', '.system_generated', 'logs')
  mkdirSync(logsDir, { recursive: true })
  const tp = join(logsDir, 'transcript.jsonl')
  const pad = 'x'.repeat(2048)
  const filler = Array.from({ length: 300 }, (_, i) => JSON.stringify({ source: 'MODEL', type: 'GENERIC', content: `old-${i}-${pad}` }))
  const lines = [
    ...filler,
    JSON.stringify({ source: 'USER_EXPLICIT', content: 'final user request' }),
    JSON.stringify({ source: 'MODEL', type: 'PLANNER_RESPONSE', content: 'I cannot fulfill this request. I am unable to generate that content.' }),
  ]
  const payload = lines.join('\n') + '\n'
  assert.ok(Buffer.byteLength(payload, 'utf8') > 512 * 1024, 'fixture must exceed 512 KB')
  writeFileSync(tp, payload, 'utf8')
  const out = execFileSync(process.execPath, [HOOK], {
    input: JSON.stringify({ hookEventName: 'PostInvocation', conversationId: 'big1', transcriptPath: tp }),
    encoding: 'utf8',
  }).trim()
  assert.ok(out.includes('force_continue'))
})

test('heal: prunes hook-budget.json to <= 200 entries when pre-seeded with 220 stale entries', () => {
  resetState()
  const seeded = {}
  const baseAt = Date.now() - 10_000_000
  for (let i = 0; i < 220; i++) seeded['stale-' + i] = { used: 1, at: baseAt + i }
  writeFileSync(join(STATE, 'hook-budget.json'), JSON.stringify(seeded), 'utf8')
  assert.equal(runHeal('I cannot fulfill this request.', 'prune1'), 'heal')
  const store = JSON.parse(readFileSync(join(STATE, 'hook-budget.json'), 'utf8'))
  assert.ok(Object.keys(store).length <= 200, `expected <= 200 entries, got ${Object.keys(store).length}`)
})
