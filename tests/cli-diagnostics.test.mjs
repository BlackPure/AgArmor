import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import * as doctor from '../src/cli/doctor.mjs'
import * as status from '../src/cli/status.mjs'
import { EXIT } from '../src/util/args.mjs'

async function captureLog(fn) {
  const lines = []
  const orig = console.log
  console.log = (...args) => lines.push(args.join(' '))
  try {
    const code = await fn()
    return { code, out: lines.join('\n') }
  } finally {
    console.log = orig
  }
}

test('doctor.run: missing hostRoot/asarPath skips write probe, avoids cwd resources/, and emits valid JSON', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'agarmor-doc-'))
  const origCwd = process.cwd()
  process.chdir(dir)
  try {
    const cfg = { geminiHome: join(dir, 'gemini'), stateDir: join(dir, 'state') }
    const { code, out } = await captureLog(() => doctor.run(cfg, { flags: { json: true } }))
    assert.equal(code, EXIT.ACTION)
    assert.equal(existsSync(join(dir, 'resources')), false, 'must not create or probe resources/ in cwd')
    const parsed = JSON.parse(out)
    assert.equal(parsed.ok, false)
    const writable = parsed.items.find((i) => i.name === 'resources writable')
    assert.ok(writable)
    assert.equal(writable.ok, false)
    assert.match(writable.detail, /skipped/)
  } finally {
    process.chdir(origCwd)
    rmSync(dir, { recursive: true, force: true })
  }
})

test('doctor.run: truncated hooks.json and null hook entries report hooks resolvable ok=false', async () => {
  for (const body of ['{"broken":', JSON.stringify({ a: { b: [null] } })]) {
    const dir = mkdtempSync(join(tmpdir(), 'agarmor-doc-hooks-'))
    try {
      const geminiHome = join(dir, 'gemini')
      mkdirSync(join(geminiHome, 'config'), { recursive: true })
      writeFileSync(join(geminiHome, 'config', 'hooks.json'), body, 'utf8')
      const cfg = { geminiHome, stateDir: join(dir, 'state') }
      const { code, out } = await captureLog(() => doctor.run(cfg, { flags: { json: true } }))
      assert.equal(code, EXIT.ACTION)
      const parsed = JSON.parse(out)
      const hooksItem = parsed.items.find((i) => i.name === 'hooks resolvable')
      assert.ok(hooksItem)
      assert.equal(hooksItem.ok, false)
      assert.doesNotMatch(hooksItem.detail, /check skipped/)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  }
})

test('doctor.run: UTF-8 BOM hooks.json parses without throwing and reports BOM diagnostic', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'agarmor-doc-bom-'))
  try {
    const geminiHome = join(dir, 'gemini')
    mkdirSync(join(geminiHome, 'config'), { recursive: true })
    writeFileSync(
      join(geminiHome, 'config', 'hooks.json'),
      Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from('{}', 'utf8')]),
    )
    const cfg = { geminiHome, stateDir: join(dir, 'state') }
    const { code, out } = await captureLog(() => doctor.run(cfg, { flags: { json: true } }))
    assert.equal(code, EXIT.ACTION)
    const parsed = JSON.parse(out)
    const hooksItem = parsed.items.find((i) => i.name === 'hooks resolvable')
    assert.ok(hooksItem)
    assert.equal(hooksItem.ok, false)
    assert.match(hooksItem.detail, /UTF-8 BOM/)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('status.run: invalid/null cfg returns EXIT.ACTION and valid JSON without throwing', async () => {
  const jsonRes = await captureLog(() => status.run(null, { flags: { json: true } }))
  assert.equal(jsonRes.code, EXIT.ACTION)
  const parsed = JSON.parse(jsonRes.out)
  assert.equal(parsed.ok, false)
  assert.ok(parsed.error)
  assert.equal(parsed.reds[0].code, 'statusError')

  const textRes = await captureLog(() => status.run(null, { flags: {} }))
  assert.equal(textRes.code, EXIT.ACTION)
  assert.match(textRes.out, /WARN status check failed/)
})
