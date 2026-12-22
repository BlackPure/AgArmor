import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync, copyFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'

export const expand = (p) => String(p || '').replace(/^~(?=$|[\\/])/, homedir())
export const sha256 = (buf) => createHash('sha256').update(buf).digest('hex')
export const sha256File = (p) => sha256(readFileSync(p))
export const sha16 = (buf) => sha256(buf).slice(0, 16)

export function ensureDir(p) { mkdirSync(p, { recursive: true }); return p }

export function atomicWrite(p, data) {
  ensureDir(dirname(p))
  const tmp = join(dirname(p), `.${process.pid}.${Date.now()}.tmp`)
  writeFileSync(tmp, data)
  try { renameSync(tmp, p) } catch (e) { try { rmSync(tmp, { force: true }) } catch {} ; throw e }
  return p
}

export function readText(p) { return readFileSync(p, 'utf8') }
export const stripBom = (t) => (t == null ? '' : String(t).replace(/^\uFEFF/, ''))

export function readJsonResult(p) {
  if (!p || !existsSync(p)) return { ok: false, exists: false, bom: false, data: null, error: 'missing' }
  let raw
  try { raw = readFileSync(p, 'utf8') }
  catch (e) { return { ok: false, exists: true, bom: false, data: null, error: e?.message || String(e) } }
  const bom = raw.charCodeAt(0) === 0xFEFF
  const clean = bom ? raw.slice(1) : raw
  if (!clean.trim()) return { ok: false, exists: true, bom, data: null, error: 'empty' }
  try { return { ok: true, exists: true, bom, data: JSON.parse(clean), error: null } }
  catch (e) { return { ok: false, exists: true, bom, data: null, error: e?.message || String(e) } }
}

export function readJson(p, fallback = null) {
  const r = readJsonResult(p)
  return r.ok ? r.data : fallback
}
export function writeJson(p, obj) { return atomicWrite(p, JSON.stringify(obj, null, 2) + '\n') }

export function copyAtomic(src, dst) {
  ensureDir(dirname(dst))
  const tmp = join(dirname(dst), `.${process.pid}.${Date.now()}.tmp`)
  copyFileSync(src, tmp)
  try { renameSync(tmp, dst) } catch (e) { try { rmSync(tmp, { force: true }) } catch {} ; throw e }
  return dst
}

export const exists = (p) => existsSync(p)
export const abs = (root, rel) => resolve(root, rel)

export const q = (p) => (/\s/.test(p) ? `"${p}"` : p)
