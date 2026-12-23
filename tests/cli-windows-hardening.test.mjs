// Windows L6 CLI integration regression coverage.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { cliTargets } from '../src/layers/cli.mjs'

const root = process.cwd()
const INSTALLED_CLI = 'D:\\Programmki\\AgyCLI\\agy.EXE'

test('cli: Windows target discovery prefers the installed PATH agy.EXE', {
  skip: process.platform !== 'win32' || !existsSync(INSTALLED_CLI),
}, () => {
  const targets = cliTargets()
  assert.ok(targets.length >= 1)
  assert.ok(targets.some((p) => /agy\.exe$/i.test(p)))
  assert.equal(targets[0].toLowerCase(), INSTALLED_CLI.toLowerCase())
})

test('cli: Windows stamp self-check uses an executable .exe suffix and persistent user env', () => {
  const src = readFileSync(join(root, 'src', 'layers', 'cli.mjs'), 'utf8')
  assert.ok(src.includes("file + (IS_WIN ? '.armor-new.exe' : '.armor-new')"))
  assert.ok(src.includes('HKCU\\\\Environment'))
  assert.ok(src.includes("execFileSync('setx'"))
  assert.ok(src.includes("'reg', ['delete', 'HKCU\\\\Environment'"))
})

test('installer: standard setup includes the CLI layer so AgPatch CLI is not left stock', () => {
  const cs = readFileSync(join(root, 'installer', 'AgArmorSetup.cs'), 'utf8')
  assert.ok(cs.includes('--layer=baseline,rules,hooks,ide,binary,cli'))
})
