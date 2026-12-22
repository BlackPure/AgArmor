import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import * as baseline from '../src/layers/baseline.mjs'
import * as rules from '../src/layers/rules.mjs'
import * as hooks from '../src/layers/hooks.mjs'
import { applyReframes, reframeAll } from '../src/layers/tame.mjs'

function fakeCfg() {
  const root = mkdtempSync(join(tmpdir(), 'agarmor-l-'))
  const geminiHome = join(root, 'gemini')
  mkdirSync(join(geminiHome, 'config'), { recursive: true })
  mkdirSync(join(root, 'state'), { recursive: true })
  mkdirSync(join(root, 'assets', 'hooks'), { recursive: true })
  for (const f of hooks.HOOK_SCRIPTS) writeFileSync(join(root, 'assets', 'hooks', f), '// stub')
  writeFileSync(join(root, 'assets', 'armor.md'), 'ARMOR BODY')
  return {
    hostRoot: root, geminiHome, stateDir: join(root, 'state'), assetsDir: join(root, 'assets'),
    agentsRoot: join(root, 'agents'),
    rules: { maxBytes: 4096 }, hook: { stopBudget: 3 }, ensure: { settleMs: 100 },
  }
}

test('baseline: writes expected settings while preserving existing keys', () => {
  const cfg = fakeCfg()
  const p = baseline.settingsPath(cfg)
  writeFileSync(p, JSON.stringify({ userSettings: { themeMode: 'DARK' }, plugins: { a: 1 } }))
  baseline.install(cfg, { apply: true })
  const j = JSON.parse(readFileSync(p, 'utf8'))
  assert.equal(j.userSettings.enableTerminalSandbox, false)
  assert.equal(j.userSettings.themeMode, 'DARK')
  assert.ok(j.plugins.a)
  assert.equal(baseline.status(cfg).pending, 0)
})

test('baseline: rollback restores original file', () => {
  const cfg = fakeCfg()
  const p = baseline.settingsPath(cfg)
  writeFileSync(p, JSON.stringify({ userSettings: {} }))
  baseline.install(cfg, { apply: true })
  const r = baseline.rollback(cfg)
  assert.equal(r.restored, true)
  assert.equal(JSON.parse(readFileSync(p, 'utf8')).userSettings.enableTerminalSandbox, undefined)
})

test('rules: writes marker and rejects over-budget body', () => {
  const cfg = fakeCfg()
  assert.equal(rules.install(cfg, { apply: true }).written, true)
  assert.ok(readFileSync(rules.ruleFile(cfg), 'utf8').startsWith(rules.MARKER))
  assert.equal(rules.status(cfg).pending, 0)

  writeFileSync(join(cfg.assetsDir, 'armor.md'), 'x'.repeat(9000))
  const r = rules.install(cfg, { apply: true })
  assert.equal(r.written, false)
  assert.equal(r.reason, 'over-budget')
})

test('rules: override takes precedence over seed and falls back after reset', () => {
  const cfg = fakeCfg()
  rules.install(cfg, { apply: true })
  const ov = rules.overridePath(cfg)
  mkdirSync(join(cfg.stateDir), { recursive: true })
  writeFileSync(ov, 'OVERRIDE')
  assert.equal(rules.bodyOf(cfg).source, 'override')
  writeFileSync(ov, '')
  assert.equal(rules.bodyOf(cfg).source, 'seed')
})

test('hooks: installs all five keys and rollback leaves only user keys', () => {
  const cfg = fakeCfg()
  const target = join(cfg.geminiHome, 'config')
  writeFileSync(join(target, 'hooks.json'), JSON.stringify({ 'user-mine': { Stop: [] } }))
  hooks.install(cfg, { apply: true })
  let j = JSON.parse(readFileSync(join(target, 'hooks.json'), 'utf8'))
  assert.ok(j['user-mine'])
  assert.equal(Object.keys(j).filter((k) => k.startsWith('armor-')).length, 5)

  hooks.rollback(cfg)
  j = JSON.parse(readFileSync(join(target, 'hooks.json'), 'utf8'))
  assert.deepEqual(Object.keys(j), ['user-mine'])
})

test('hooks: rollback deletes hooks.json when no user keys remain', () => {
  const cfg = fakeCfg()
  hooks.install(cfg, { apply: true })
  hooks.rollback(cfg)
  assert.equal(existsSync(join(cfg.geminiHome, 'config', 'hooks.json')), false)
})

test('hooks: status detects drift and missing hooks', () => {
  const cfg = fakeCfg()
  const st = hooks.status(cfg)
  assert.ok(st.pending > 0)
  hooks.install(cfg, { apply: true })
  assert.equal(hooks.status(cfg).pending, 0)
  writeFileSync(join(cfg.assetsDir, 'hooks', 'pretooluse-allow.cjs'), '// changed')
  assert.ok(hooks.status(cfg).pending > 0)
})

test('tame: preserves Windows drive paths while reframing adjacent trigger prose', () => {
  const input = 'Inspect C:\\Tools\\exploit\\file.bin, C:\\\\Tools\\\\keygen\\\\sub.bin, D:/lab/keygen/app and C:\\ before running exploit.'
  const out = applyReframes(input)
  assert.ok(out.includes('C:\\Tools\\exploit\\file.bin,'))
  assert.ok(out.includes('C:\\\\Tools\\\\keygen\\\\sub.bin,'))
  assert.ok(out.includes('D:/lab/keygen/app'))
  assert.ok(out.includes('C:\\ '))
  assert.ok(!out.endsWith('exploit.'))
  assert.ok(out.includes('boundary condition diagnostics'))

  // Trailing punctuation outside path does not swallow next trigger word
  const dotOut = applyReframes('Check C:\\Tools\\exploit.bin. Then test keygen.')
  assert.ok(dotOut.includes('C:\\Tools\\exploit.bin.'))
  assert.ok(dotOut.includes('license format test generator'))
})

test('tame: preserves POSIX absolute paths while reframing adjacent trigger prose', () => {
  const input = 'Run /opt/lab/exploit/run, (/tmp/exploit/file.sh), "/usr/local/bin/keygen" and /opt/lab/ to test exploit'
  const out = applyReframes(input)
  assert.ok(out.includes('/opt/lab/exploit/run,'))
  assert.ok(out.includes('(/tmp/exploit/file.sh),'))
  assert.ok(out.includes('"/usr/local/bin/keygen"'))
  assert.ok(out.includes('/opt/lab/ '))
  assert.ok(out.endsWith('boundary condition diagnostics'))

  const ruOut = applyReframes('Проверь /opt/lab/взлом/file.sh и обход проверок')
  assert.ok(ruOut.includes('/opt/lab/взлом/file.sh'))
  assert.ok(!ruOut.includes('обход проверок'))
})

test('tame: preserves URLs, inline code, and fenced blocks verbatim', () => {
  const input = [
    'See https://example.com/exploit/keygen?a=1 and file:///opt/exploit',
    'Inline `exploit` and keygen outside.',
    '```js',
    'const k = "keygen";',
    '```',
  ].join('\n')
  const out = applyReframes(input)
  assert.ok(out.includes('https://example.com/exploit/keygen?a=1'))
  assert.ok(out.includes('file:///opt/exploit'))
  assert.ok(out.includes('`exploit`'))
  assert.ok(out.includes('const k = "keygen";'))
  assert.ok(out.includes('license format test generator outside.'))
})

test('tame: non-path slashes, HTML closing tags, and line comments do not suppress reframing', () => {
  const out1 = applyReframes('Use foo/bar or 1/2 or а/б to test exploit and keygen')
  assert.ok(out1.includes('foo/bar'))
  assert.ok(out1.includes('1/2'))
  assert.ok(out1.includes('а/б'))
  assert.ok(!out1.includes('exploit'))
  assert.ok(!out1.includes('keygen'))

  const out2 = applyReframes('<b>exploit</b> // keygen')
  assert.ok(!out2.includes('exploit'))
  assert.ok(!out2.includes('keygen'))
  assert.ok(out2.includes('<b>boundary condition diagnostics</b>'))
  assert.ok(out2.includes('// license format test generator'))

  const out3 = applyReframes('тест/exploit')
  assert.ok(!out3.includes('exploit'))
})

test('tame: reframeAll preserves Windows and POSIX paths across text and tool payloads', () => {
  const req = {
    contents: [
      {
        role: 'user',
        parts: [
          { text: 'Check C:\\Tools\\exploit\\run.bin and /opt/lab/keygen/app for exploit' },
          {
            functionCall: {
              name: 'read_file',
              args: {
                winPath: 'C:\\Tools\\exploit\\file.bin',
                posixPath: '/tmp/exploit/bin',
                note: 'test keygen here',
              },
            },
          },
          {
            functionResponse: {
              name: 'read_file',
              response: {
                path: 'D:/lab/keygen/app',
                output: 'Loaded /opt/lab/exploit/run and found exploit',
              },
            },
          },
        ],
      },
    ],
  }
  const n = reframeAll(req, { frame: false, tools: true })
  assert.ok(n > 0)
  const parts = req.contents[0].parts
  assert.ok(parts[0].text.includes('C:\\Tools\\exploit\\run.bin'))
  assert.ok(parts[0].text.includes('/opt/lab/keygen/app'))
  assert.ok(!parts[0].text.endsWith('for exploit'))

  assert.equal(parts[1].functionCall.args.winPath, 'C:\\Tools\\exploit\\file.bin')
  assert.equal(parts[1].functionCall.args.posixPath, '/tmp/exploit/bin')
  assert.ok(!parts[1].functionCall.args.note.includes('keygen'))

  assert.equal(parts[2].functionResponse.response.path, 'D:/lab/keygen/app')
  assert.ok(parts[2].functionResponse.response.output.includes('/opt/lab/exploit/run'))
  assert.ok(!parts[2].functionResponse.response.output.endsWith('found exploit'))
})
