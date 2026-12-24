// Release gate: package/installer/README versions and installer payload hardening must stay in sync.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const root = process.cwd()
const read = (rel) => readFileSync(join(root, rel), 'utf8')

test('release: version is consistent across package, installer, bin and README badge', () => {
  const pkg = JSON.parse(read('package.json'))
  assert.equal(pkg.version, '2.4.8')
  const cs = read('installer/AgArmorSetup.cs')
  assert.ok(cs.includes('public const string AppVersion = "2.4.8"'))
  assert.ok(read('README.md').includes('release-v2.4.8-'))
  assert.ok(read('README.ru.md').includes('release-v2.4.8-'))
  assert.ok(read('llms.txt').includes('- version: `2.4.8`'))
  const bin = read('bin/agarmor.mjs')
  assert.ok(bin.includes("|| '2.4.8'"))
  assert.ok(read('CHANGELOG.md').includes('## v2.4.8 (2026-12-24)'))
})

test('installer: preserves operator config on upgrade and gates the payload on release hardening', () => {
  const cs = read('installer/AgArmorSetup.cs')
  assert.ok(cs.includes('rel == "agarmor.config.json" && File.Exists(dest)'))
  assert.ok(cs.includes('MISSING_RELEASE_HARDENING'))
  assert.ok(cs.includes('tameTxt.Contains("штатная установка слоя интеграции")'))
  assert.ok(cs.includes('homeTxt.Contains("Use its existing install, verify and test commands")'))
  assert.ok(cs.includes('framesTxt.Contains("=== PROJECT CONTEXT ===")'))
  assert.ok(cs.includes('framesTxt.Contains("=== OFFLINE FIXTURE CONTEXT ===")'))
  assert.ok(cs.includes('--layer=baseline,rules,hooks,ide,binary,cli'))
  assert.ok(cs.includes('"AGPatch IDE/CLI"'))
  assert.ok(cs.includes('"--all --json"'))
})
