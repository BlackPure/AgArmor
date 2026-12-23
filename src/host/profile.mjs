//
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { readJson, sha256File } from '../util/fs.mjs'
import { hostVersion, listProfiles, profilePath } from '../util/paths.mjs'

export const OWN_MARKER_DEFAULT = '**[ARMOR v3]'

export const FOREIGN_MARKERS = [
  'aarmor', '[dsh-purge]', 'dsh-armor', 'ARMOR-SEAT-POJIA', 'OPERATING DIRECTIVE',
]

export function loadProfile(cfg, version = null) {
  const v = version || hostVersion(cfg.hostRoot)
  if (!v) return { ok: false, error: 'host-version-unknown' }
  const p = profilePath(cfg, v)
  if (!existsSync(p)) {
    return { ok: false, error: 'no-profile', version: v, known: listProfiles(cfg) }
  }
  const profile = readJson(p, null)
  if (!profile) return { ok: false, error: 'profile-unreadable', version: v }
  return { ok: true, version: v, profile, path: p }
}

export function hostIdentity(cfg) {
  const out = { root: cfg.hostRoot, binary: cfg.binaryPath, asar: cfg.asarPath }
  if (!cfg.hostRoot) { out.error = 'host-not-found'; return out }
  if (!existsSync(cfg.binaryPath)) out.error = 'binary-missing'
  if (!existsSync(cfg.asarPath)) out.asarMissing = true
  out.version = hostVersion(cfg.hostRoot)
  return out
}

function matchesExactBinary(binSpec, size, sha) {
  if (!binSpec) return false
  if (binSpec.size !== undefined && size === binSpec.size && sha === binSpec.sha256) return true
  const plats = binSpec.platforms
  if (plats && typeof plats === 'object') {
    for (const p of Object.values(plats)) {
      if (p && p.size !== undefined && size === p.size && sha === p.sha256) return true
    }
  }
  return false
}

export function shapeGate(cfg, profile, buf) {
  const marker = profile?.binary?.marker || OWN_MARKER_DEFAULT
  const armored = buf.includes(Buffer.from(marker, 'utf8'))
  const problems = []

  const size = cfg.binaryPath && existsSync(cfg.binaryPath) ? readFileSync(cfg.binaryPath).length : -1
  const sha = cfg.binaryPath && existsSync(cfg.binaryPath) ? sha256File(cfg.binaryPath) : null

  const foreign = FOREIGN_MARKERS.filter((m) => m !== marker && buf.includes(Buffer.from(m, 'utf8')))
  if (foreign.length) problems.push('foreign-armor:' + foreign[0])
  const foreignStrict = foreign.filter((m) => m !== 'aarmor')

  const plan = require_plan(buf, profile)
  const total = plan.total
  const accomplished = plan.accomplished ?? 0
  // Once a binary is armored, the old anchors are gone and planEdits counts them as
  // consumed (accomplished > 0). Classifying armored vs armored-residual must look at
  // what is actually still unpatched: covered anchors + non-block misses.
  const nonBlockMisses = (plan.report?.misses || []).filter((m) => !String(m).startsWith('block:')).length
  const residual = (plan.covered ?? 0) + nonBlockMisses
  const pending = armored ? residual : accomplished

  let shape
  if (foreignStrict.length) shape = 'foreign-armor'
  else if (armored && residual === 0) shape = 'armored'
  else if (armored) shape = 'armored-residual'
  else if (matchesExactBinary(profile?.binary, size, sha)) shape = 'exact'
  else if (total > 0 && accomplished / total >= 0.9) shape = 'near'
  else shape = 'foreign'

  if (shape === 'foreign') problems.push('anchor-coverage:' + accomplished + '/' + total)
  return { shape, problems, armored, pending, total, size, sha, foreign }
}

export const ALLOWED = {
  exact: ['install', 'ensure', 'rollback', 'probe', 'reanchor'],
  near: ['probe', 'reanchor', 'ensure', 'rollback'],
  foreign: ['probe', 'reanchor'],
  armored: ['rollback', 'verify', 'probe'],
  'armored-residual': ['ensure', 'reanchor', 'verify', 'rollback', 'probe'],
  'foreign-armor': ['probe', 'verify'],
}

export const allowed = (shape, action) => (ALLOWED[shape] || []).includes(action)

import { planEdits } from './anchors.mjs'
function require_plan(buf, profile) {
  try { return planEdits(buf, profile) } catch { return { edits: [], total: 0, accomplished: 0, covered: 0, report: { misses: [] } } }
}
