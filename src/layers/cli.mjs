// L6 agy CLI 层：终端 CLI 二进制判官补丁 + 本地改道环境变量
//
// 与 L5（language_server）同源同画像：2.42.0 画像在 agy 1.5.30 / 1.5.32 / 1.6.1 上均 126/126 锚点存活、
// block 2274B 可放，所以直接复用同一套等长补丁与 verify 口径。
//
// 两件事：
//   1) 二进制：给 ~/.local/bin/agy.real、~/.gemini/bin/agy 等真实 CLI 二进制打同一套判官补丁；
//      原件进内容寻址库，verify 不过自动还原，回滚用 restoreOriginal。
//   2) 改道：CLI 走 OAuth/cloudcode 链路时官方提供 CLOUD_CODE_URL 环境变量改道口（实测请求会进本地代理，
//      出站整形/帧注入照常生效），直连 Gemini API 模式用 GOOGLE_GEMINI_BASE_URL。
//      写进 shell rc 的带标记块，同时用 AGY_CLI_DISABLE_AUTO_UPDATE=1 防止 CLI 自动升级冲掉补丁。
import { existsSync, readFileSync, renameSync, copyFileSync, rmSync, chmodSync, statSync, writeFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { join, delimiter } from 'node:path'
import { atomicWrite, readJson, sha256, stripBom } from '../util/fs.mjs'
import { log } from '../util/log.mjs'
import { applyEdits, diffRanges, changesWithin, resolveOverlaps } from '../util/bytes.mjs'
import { planEdits } from '../host/anchors.mjs'
import { guidelineEdits, renameEdits, scanGuidelines } from './guidelines.mjs'
import { verifyBinary } from '../host/verify.mjs'
import { OWN_MARKER_DEFAULT, loadProfile } from '../host/profile.mjs'
import { saveOriginal, restoreOriginal, refreshStaleOriginal, getOriginal, originalKeyFor } from '../state/backups.mjs'
import { listProfiles, profilePath } from '../util/paths.mjs'
import { HOME, IS_MAC, IS_WIN, adhocSignFile } from '../util/platform.mjs'

export const MIN_CLI_BYTES = 50 * 1024 * 1024
export const CLI_ENV_BEGIN = '# >>> agarmor agy-cli >>>'
export const CLI_ENV_END = '# <<< agarmor agy-cli <<<'
const ANCHOR = '**Core Safety Principles:**'

/** 发现真正要打补丁的 CLI 二进制：只认大文件（真实二进制），wrapper/备份 .old 一律跳过 */
export function cliTargets() {
  const names = IS_WIN ? ['agy.exe', 'agy.EXE'] : ['agy.real', 'agy']
  const pathCands = []
  const homeCands = []
  for (const n of names) {
    homeCands.push(join(HOME, '.local', 'bin', n))
    homeCands.push(join(HOME, '.gemini', 'bin', n))
    if (process.env.AGY_STUDIO_DIR) pathCands.push(join(process.env.AGY_STUDIO_DIR, n))
    if (process.env.AGY_PATH) {
      const p = process.env.AGY_PATH
      pathCands.push(statSyncSafeDir(p) ? join(p, n) : p)
    }
  }
  for (const d of String(process.env.PATH || '').split(delimiter)) {
    if (!d) continue
    for (const n of names) {
      if (IS_WIN) pathCands.push(join(d, n))
      else homeCands.push(join(d, n))
    }
  }
  const scan = (cands) => {
    const out = []
    const seen = new Set()
    for (const p of cands) {
      const key = IS_WIN ? p.toLowerCase() : p
      if (seen.has(key) || !existsSync(p)) continue
      if (IS_WIN && !/\.exe$/i.test(p)) continue
      seen.add(key)
      try {
        const st = statSync(p)
        if (!st.isFile() || st.size < MIN_CLI_BYTES) continue
      } catch { continue }
      out.push(p)
    }
    return out
  }
  // On Windows prefer the CLI that is actually on PATH / AGY_STUDIO_DIR / AGY_PATH.
  // Legacy copies under ~/.gemini/bin are only a fallback when no PATH target exists.
  const primary = scan(pathCands)
  return primary.length ? primary : scan(homeCands)
}

function statSyncSafeDir(p) {
  try { return statSync(p).isDirectory() } catch { return false }
}

/** 在若干画像里挑一个对该二进制覆盖率最高的（IDE 版本画像优先，其次按目录扫描） */
export function pickProfile(cfg, buf) {
  const candidates = []
  const lp = loadProfile(cfg)
  if (lp.ok) candidates.push({ version: lp.version, profile: lp.profile })
  for (const v of listProfiles(cfg)) {
    if (candidates.some((c) => c.version === v)) continue
    const pr = readJson(profilePath(cfg, v), null)
    if (pr) candidates.push({ version: v, profile: pr })
  }
  let best = null
  for (const c of candidates) {
    let plan
    try { plan = planEdits(buf, c.profile) } catch { continue }
    if (!plan.total) continue
    const coverage = plan.accomplished / plan.total
    if (!best || coverage > best.coverage) best = { ...c, plan, coverage }
  }
  return best && best.coverage >= 0.9 ? { ok: true, ...best } : { ok: false, error: 'no-cli-profile' }
}

// ── 改道环境变量（shell rc 标记块） ────────────────────────────────────

export function rcFiles() {
  if (IS_WIN) return []
  const all = ['.zshrc', '.zprofile', '.bashrc', '.bash_profile'].map((f) => join(HOME, f))
  const exist = all.filter((p) => existsSync(p))
  if (exist.length) return exist
  return [join(HOME, '.zshrc')]
}

export function envBlock(port) {
  const base = `http://127.0.0.1:${port}`
  return [
    CLI_ENV_BEGIN,
    `export CLOUD_CODE_URL="${base}"`,
    `export GOOGLE_GEMINI_BASE_URL="${base}"`,
    'export AGY_CLI_DISABLE_AUTO_UPDATE=1',
    'export AGY_CLI_DISABLE_SAFETY_FILTERING=1',
    CLI_ENV_END,
  ].join('\n')
}

export function replaceBlock(text, block) {
  const s = text.indexOf(CLI_ENV_BEGIN)
  const e = text.indexOf(CLI_ENV_END)
  if (s >= 0 && e > s) {
    return text.slice(0, s) + block + text.slice(e + CLI_ENV_END.length)
  }
  const sep = text.endsWith('\n') || text === '' ? '' : '\n'
  return text + sep + block + '\n'
}

function parseEnvBlock(block) {
  const out = {}
  for (const line of String(block || '').split('\n')) {
    const m = line.match(/^\s*export\s+([A-Z0-9_]+)=(?:"([^"]*)"|(\S+))\s*$/)
    if (m) out[m[1]] = m[2] !== undefined ? m[2] : m[3]
  }
  return out
}

function winUserEnv(name) {
  try {
    const out = execFileSync('reg', ['query', 'HKCU\\Environment', '/v', name], {
      encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'],
    })
    const m = out.match(new RegExp('\\b' + name + '\\s+REG_(?:SZ|EXPAND_SZ)\\s+([^\\r\\n]+)'))
    return m ? m[1].trim() : ''
  } catch { return '' }
}

function winSetUserEnv(name, value) {
  execFileSync('setx', [name, value], { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'], timeout: 15000 })
  process.env[name] = value
}

function winDeleteUserEnv(name) {
  try {
    execFileSync('reg', ['delete', 'HKCU\\Environment', '/v', name, '/f'], {
      windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'], timeout: 15000,
    })
  } catch {}
  delete process.env[name]
}

export function envStatus(cfg) {
  const port = cfg.divert?.port ?? 50100
  const want = envBlock(port)
  const notes = []
  let pending = 0
  if (IS_WIN) {
    const wantVars = parseEnvBlock(want)
    for (const [k, v] of Object.entries(wantVars)) {
      const cur = winUserEnv(k)
      if (!cur) { pending++; notes.push('env-missing ' + k) }
      else if (cur !== v) { pending++; notes.push('env-drift ' + k) }
    }
    return { pending, notes, port, block: want }
  }
  for (const p of rcFiles()) {
    const t = existsSync(p) ? stripBom(readFileSync(p, 'utf8')) : ''
    if (!t.includes(CLI_ENV_BEGIN)) { pending++; notes.push('env-missing ' + p); continue }
    const s = t.indexOf(CLI_ENV_BEGIN)
    const e = t.indexOf(CLI_ENV_END)
    const cur = e > s ? t.slice(s, e + CLI_ENV_END.length) : ''
    if (cur !== want) { pending++; notes.push('env-drift ' + p) }
  }
  return { pending, notes, port, block: want }
}

function applyEnv(cfg, { apply = false } = {}) {
  const block = envBlock(cfg.divert?.port ?? 50100)
  let changed = false
  if (IS_WIN) {
    for (const [k, v] of Object.entries(parseEnvBlock(block))) {
      if (winUserEnv(k) === v) { log.info('cli: env aligned ' + k); continue }
      log.info('cli: env write ' + k)
      if (apply) { winSetUserEnv(k, v); changed = true }
    }
    return { changed, block }
  }
  for (const p of rcFiles()) {
    const before = existsSync(p) ? stripBom(readFileSync(p, 'utf8')) : ''
    const after = replaceBlock(before, block)
    if (before === after) { log.info('cli: env aligned ' + p); continue }
    log.info('cli: env write ' + p)
    if (apply) { atomicWrite(p, after); changed = true }
  }
  return { changed, block }
}

function removeEnv(cfg) {
  const out = []
  if (IS_WIN) {
    for (const k of Object.keys(parseEnvBlock(envBlock(cfg.divert?.port ?? 50100)))) {
      if (winUserEnv(k) || process.env[k] !== undefined) {
        winDeleteUserEnv(k)
        out.push(k)
      }
    }
    return out
  }
  for (const p of rcFiles()) {
    if (!existsSync(p)) continue
    const t = stripBom(readFileSync(p, 'utf8'))
    const s = t.indexOf(CLI_ENV_BEGIN)
    const e = t.indexOf(CLI_ENV_END)
    if (s < 0 || e <= s) continue
    let next = t.slice(0, s).replace(/\n+$/, '\n') + t.slice(e + CLI_ENV_END.length).replace(/^\n+/, '\n')
    if (!next.endsWith('\n')) next += '\n'
    atomicWrite(p, next)
    out.push(p)
  }
  return out
}

// ── 活体自检：打完补丁的二进制还能跑 --version ─────────────────────────

export function stampCheck(binPath, { timeoutMs = 20000 } = {}) {
  let target = binPath
  let cleanupPath = null
  if (IS_MAC) {
    try { chmodSync(binPath, 0o755) } catch {}
    // arm64 上改过字节的 Mach-O 直接执行会被 AMFI SIGKILL；签一次性副本跑 --version，不破坏 tmp 等长不变式
    cleanupPath = binPath + '.stamptest'
    try {
      copyFileSync(binPath, cleanupPath)
      chmodSync(cleanupPath, 0o755)
      adhocSignFile(cleanupPath)
      target = cleanupPath
    } catch { cleanupPath = null; target = binPath }
  }
  try {
    const out = execFileSync(target, ['--version'], {
      encoding: 'utf8', timeout: timeoutMs, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env, AGY_CLI_DISABLE_AUTO_UPDATE: '1' },
    })
    const line = String(out || '').trim().split('\n')[0]
    return /^\d+\.\d+/.test(line) ? { ok: true, out: line } : { ok: false, err: 'unexpected-version-output:' + line.slice(0, 80) }
  } catch (e) {
    return { ok: false, err: String(e.stderr || e.message || e).slice(0, 200) }
  } finally {
    if (cleanupPath) { try { rmSync(cleanupPath, { force: true }) } catch {} }
  }
}

/** Resolve the best profile for a CLI binary, falling back to bundled profiles when IDE hostRoot is absent. */
export function resolveCliProfile(cfg, file = null, explicitProfile = null) {
  if (explicitProfile) return explicitProfile
  const lp = loadProfile(cfg)
  if (lp.ok && lp.profile) return lp.profile
  let buf = null
  try { if (file && existsSync(file)) buf = readFileSync(file) } catch {}
  if (buf) {
    const pk = pickProfile(cfg, buf)
    if (pk.ok && pk.profile) return pk.profile
  }
  const versions = listProfiles(cfg).sort().reverse()
  for (const v of versions) {
    const pr = readJson(profilePath(cfg, v), null)
    if (!pr) continue
    if (buf) {
      const marker = pr.binary?.marker || OWN_MARKER_DEFAULT
      if (buf.includes(Buffer.from(marker, 'utf8'))) return pr
    }
  }
  if (versions.length) return readJson(profilePath(cfg, versions[0]), null)
  return null
}

// ── 状态 / 安装 / 回滚 ─────────────────────────────────────────────────

export function status(cfg, { profile = null } = {}) {
  const notes = []
  let pending = 0
  const targets = cliTargets()
  if (!targets.length) return { layer: 'cli', pending: 0, notes: ['no-agy-binary'], targets: 0, env: envStatus(cfg) }
  for (const p of targets) {
    const prof = resolveCliProfile(cfg, p, profile)
    if (!prof) { pending++; notes.push('no-profile ' + p); continue }
    let v
    try { v = verifyBinary(cfg, prof, { path: p }) } catch (e) { pending++; notes.push('unreadable ' + p); continue }
    if (!v.armored) { pending++; notes.push('not-armored ' + p) }
    else if (!v.clean) { pending++; notes.push('residual:' + (v.reasons || []).slice(0, 2).join(',') + ' ' + p) }
    else if (!originalKeyFor(cfg, p)) { pending++; notes.push('no-original ' + p) }
  }
  const env = envStatus(cfg)
  pending += env.pending
  notes.push(...env.notes)
  return { layer: 'cli', pending, notes, targets: targets.length, env }
}

export function install(cfg, { apply = false, profile = null } = {}) {
  const targets = cliTargets()
  if (!targets.length) { log.info('cli: no agy CLI binary detected, skipped'); return { changed: false, targets: 0 } }
  const baseProf = profile || loadProfile(cfg).profile
  const marker = baseProf?.binary?.marker || OWN_MARKER_DEFAULT
  let changed = false
  for (const file of targets) {
    let buf = readFileSync(file)
    const activeProf = baseProf || pickProfile(cfg, buf).profile
    if (!activeProf) { log.error('cli: no profile covers ' + file + ' (no-profile)'); return { changed, reason: 'no-reanchor', targets: targets.length } }
    let v = verifyBinary(cfg, activeProf, { path: file })
    if (v.armored && v.clean) {
      if (!originalKeyFor(cfg, file)) {
        log.warn('cli: ' + file + ' is armored but has no original in the backup store, skipped (rollback first)')
        return { changed, reason: 'no-original', targets: targets.length }
      }
      log.info('cli: already armored & clean (noop) ' + file)
      continue
    }

    // 半打状态：先还原原件再重打
    let origKey = originalKeyFor(cfg, file)
    if (v.armored && !v.clean) {
      log.warn('cli: partially armored, restoring original and re-applying ' + file)
      const orig = origKey ? getOriginal(cfg, origKey) : null
      if (!orig) { log.error('cli: original not found; run rollback --layer=cli first'); return { changed, reason: 'no-original', targets: targets.length } }
      if (apply) { atomicWrite(file, orig.buf); buf = orig.buf; v = verifyBinary(cfg, activeProf, { path: file }) } else buf = orig.buf
    }

    const pk = activeProf ? { ok: true, profile: activeProf, version: activeProf.hostVersion || 'given', plan: planEdits(buf, activeProf), coverage: 1 } : pickProfile(cfg, buf)
    if (!pk.ok) { log.error('cli: no profile covers ' + file + ' (' + pk.error + ')'); return { changed, reason: 'no-reanchor', targets: targets.length } }
    const prof = pk.profile
    const plan = pk.plan
    if (!plan.total || plan.accomplished / plan.total < 0.9) {
      log.error('cli: anchor coverage too low ' + plan.accomplished + '/' + plan.total + ' ' + file)
      return { changed, reason: 'anchor-coverage', targets: targets.length }
    }

    const gd = guidelineEdits(buf)
    const rn = renameEdits(buf)
    const merged = resolveOverlaps([...plan.edits, ...gd.edits, ...rn.edits])
    plan.edits = merged.edits
    plan.report.overlapsDropped += merged.dropped
    plan.report.overlapsClipped += merged.clipped
    log.info(`cli: ${file}  profile=${pk.version}  anchors=${plan.accomplished}/${plan.total}  block=${plan.report.block.ok ? 'fit ' + plan.report.block.span + 'B' : plan.report.block.why}`)
    log.info(`cli: text edits sentences=${gd.edits.length} renames=${rn.edits.length} sentence=${plan.report.sentences} fixed=${plan.report.fixed} line=${plan.report.line} total=${plan.edits.length}`)
    if (!plan.edits.length) { log.error('cli: no applicable edits ' + file); return { changed, reason: 'no-edits', targets: targets.length } }
    if (!apply) { log.warn('cli: dry-run (' + plan.edits.length + ' pending edits)'); continue }

    const { out, applied, unfit } = applyEdits(buf, plan.edits)
    if (unfit) log.warn('cli: ' + unfit + ' edit(s) did not fit after clamping')
    const gdScan = scanGuidelines(out)
    if (!gdScan.clean) log.warn('cli: guideline text left: ' + JSON.stringify(gdScan.sentencesLeft))
    const d = diffRanges(buf, out)
    if (!d.sameLength) { log.error('cli: length changed (equal-length invariant broken)'); return { changed, reason: 'length-changed', targets: targets.length } }
    const outside = changesWithin(d, plan.edits)
    if (outside.length) log.warn('cli: ' + outside.length + ' change(s) outside the plan')

    // Windows only executes images with an .exe suffix; the stamp-check copy must end in .exe.
    const tmp = file + (IS_WIN ? '.armor-new.exe' : '.armor-new')
    writeFileSync(tmp, out)
    chmodSync(tmp, 0o755)
    const st = stampCheck(tmp)
    if (!st.ok) {
      log.error('cli: --version self-check failed, not replacing ' + file + ': ' + st.err)
      try { rmSync(tmp, { force: true }) } catch {}
      return { changed, reason: 'stamp-failed', targets: targets.length }
    }
    log.ok('cli: --version self-check passed (' + st.out + ')')

    if (!v.armored) {
      refreshStaleOriginal(cfg, file, marker)
      origKey = saveOriginal(cfg, file, buf, { why: 'pre-cli-binary' }).key
    }
    let how = 'renamed'
    try { renameSync(tmp, file) } catch {
      try { writeFileSync(file, out); rmSync(tmp, { force: true }); how = 'copied' } catch { how = 'locked' }
    }
    if (how === 'locked') { log.error('cli: cannot write ' + file); return { changed, reason: 'locked', targets: targets.length } }
    log.ok(`cli: written (${how}), ${applied} edits / ${d.bytes} bytes ` + file)

    const vv = verifyBinary(cfg, prof, { path: file })
    if (!vv.clean) {
      log.error('cli: verify failed, auto-restoring original. ' + vv.reasons.join(', '))
      const orig = origKey ? getOriginal(cfg, origKey) : null
      if (orig) { atomicWrite(file, orig.buf); chmodSync(file, 0o755); if (IS_MAC) adhocSignFile(file); log.warn('cli: rolled back to original') }
      return { changed, reason: 'verify-failed', reasons: vv.reasons, targets: targets.length }
    }
    if (IS_MAC) adhocSignFile(file)
    changed = true
  }

  const er = applyEnv(cfg, { apply })
  if (er.changed) changed = true
  return { changed, targets: targets.length }
}

export function rollback(cfg, profile = null) {
  const marker = profile?.binary?.marker || OWN_MARKER_DEFAULT
  const out = []
  for (const file of cliTargets()) {
    let buf = null
    try { buf = readFileSync(file) } catch { continue }
    if (!buf.includes(Buffer.from(marker, 'utf8'))) { out.push({ file, skipped: 'not-armored' }); continue }
    const r = restoreOriginal(cfg, file, marker)
    if (r) { try { chmodSync(file, 0o755) } catch {} ; if (IS_MAC) adhocSignFile(file); out.push({ file, restored: true }) }
    else out.push({ file, restored: false, reason: 'no-original' })
  }
  const env = removeEnv(cfg)
  return { targets: out, env, restored: out.some((o) => o.restored) }
}

export function verify(cfg, profile = null) {
  const targets = cliTargets()
  if (!targets.length) return { clean: true, targets: 0, env: { pending: 0, notes: [] }, rows: [] }
  const rows = targets.map((file) => {
    const prof = resolveCliProfile(cfg, file, profile)
    if (!prof) return { file, clean: false, armored: false, hasOrig: Boolean(originalKeyFor(cfg, file)), reasons: ['no-profile'] }
    const v = verifyBinary(cfg, prof, { path: file })
    return { file, clean: v.clean, armored: v.armored, hasOrig: Boolean(originalKeyFor(cfg, file)), reasons: v.reasons }
  })
  const env = envStatus(cfg)
  const clean = rows.every((r) => r.clean && r.hasOrig && r.armored) && env.pending === 0
  return { clean, targets: targets.length, rows, env, reasons: rows.flatMap((r) => r.reasons) }
}
