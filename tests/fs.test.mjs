import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { atomicWrite, copyAtomic, stripBom, readJson, readJsonResult } from '../src/util/fs.mjs'

test('atomicWrite: handles rapid same-millisecond writes cleanly without leaving .tmp files', () => {
  const dir = mkdtempSync(join(tmpdir(), 'agarmor-fs-'))
  try {
    const target = join(dir, 'state.json')
    for (let i = 0; i < 25; i++) {
      atomicWrite(target, JSON.stringify({ seq: i }))
    }
    assert.deepEqual(JSON.parse(readFileSync(target, 'utf8')), { seq: 24 })
    const leftovers = readdirSync(dir).filter((f) => f.endsWith('.tmp'))
    assert.deepEqual(leftovers, [])
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('copyAtomic: copies cleanly and removes temporary file when rename fails', () => {
  const dir = mkdtempSync(join(tmpdir(), 'agarmor-fs-copy-'))
  try {
    const src = join(dir, 'src.txt')
    const dst = join(dir, 'dst.txt')
    writeFileSync(src, 'payload-123', 'utf8')
    copyAtomic(src, dst)
    assert.equal(readFileSync(dst, 'utf8'), 'payload-123')

    // Attempting to overwrite a directory with a file triggers rename failure; tmp file must be cleaned up.
    const dirTarget = join(dir, 'subdir')
    const nested = join(dirTarget, 'keep.txt')
    atomicWrite(nested, 'x')
    assert.throws(() => copyAtomic(src, dirTarget))
    const leftovers = readdirSync(dir).filter((f) => f.endsWith('.tmp'))
    assert.deepEqual(leftovers, [], 'copyAtomic must not leak .tmp files on rename failure')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('stripBom: handles null, undefined, plain text, and BOM-prefixed strings', () => {
  assert.equal(stripBom(null), '')
  assert.equal(stripBom(undefined), '')
  assert.equal(stripBom('hello'), 'hello')
  assert.equal(stripBom('\uFEFF{"a":1}'), '{"a":1}')
})

test('readJson and readJsonResult: handle valid, BOM, empty, truncated, missing, and directory paths', () => {
  const dir = mkdtempSync(join(tmpdir(), 'agarmor-fs-json-'))
  try {
    const valid = join(dir, 'valid.json')
    writeFileSync(valid, '{"ok":true}', 'utf8')
    assert.deepEqual(readJson(valid), { ok: true })
    assert.deepEqual(readJsonResult(valid), { ok: true, exists: true, bom: false, data: { ok: true }, error: null })

    const withBom = join(dir, 'bom.json')
    writeFileSync(withBom, Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from('{"bom":1}', 'utf8')]))
    assert.deepEqual(readJson(withBom), { bom: 1 })
    assert.deepEqual(readJsonResult(withBom), { ok: true, exists: true, bom: true, data: { bom: 1 }, error: null })

    const bomOnly = join(dir, 'bom-only.json')
    writeFileSync(bomOnly, Buffer.from([0xef, 0xbb, 0xbf]))
    assert.deepEqual(readJson(bomOnly, { fb: 1 }), { fb: 1 })
    assert.deepEqual(readJsonResult(bomOnly), { ok: false, exists: true, bom: true, data: null, error: 'empty' })

    const empty = join(dir, 'empty.json')
    writeFileSync(empty, '   \n', 'utf8')
    assert.equal(readJson(empty, null), null)
    assert.deepEqual(readJsonResult(empty), { ok: false, exists: true, bom: false, data: null, error: 'empty' })

    const truncated = join(dir, 'truncated.json')
    writeFileSync(truncated, '{"a":', 'utf8')
    assert.equal(readJson(truncated, 'fallback'), 'fallback')
    const tr = readJsonResult(truncated)
    assert.equal(tr.ok, false)
    assert.equal(tr.exists, true)
    assert.equal(tr.bom, false)
    assert.ok(tr.error)

    const missing = join(dir, 'missing.json')
    assert.equal(readJson(missing, 'none'), 'none')
    assert.deepEqual(readJsonResult(missing), { ok: false, exists: false, bom: false, data: null, error: 'missing' })
    assert.deepEqual(readJsonResult(''), { ok: false, exists: false, bom: false, data: null, error: 'missing' })

    const sub = join(dir, 'adir')
    mkdirSync(sub)
    assert.equal(readJson(sub, 'fb'), 'fb')
    const dr = readJsonResult(sub)
    assert.equal(dr.ok, false)
    assert.equal(dr.exists, true)
    assert.ok(dr.error)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
