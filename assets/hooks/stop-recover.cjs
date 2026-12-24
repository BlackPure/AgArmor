// Stop: continue once on abnormal terminations (ERROR / FAIL / ABORT / INTERRUPT / BLOCK /
// TIMEOUT / CANCELED_BY_ERROR / UNKNOWN), but never on explicit content-filter, safety,
// quota or user-cancel terminations.
const fs = require('fs')
const path = require('path')
const crypto = require('crypto')

const CONTINUE_RE = /(ERROR|FAIL|ABORT|INTERRUPT|TIMEOUT|CANCELED_BY_ERROR|UNKNOWN)/i
const NEVER_RE = /(USER_CANCELED|CONTENT_FILTER|SAFETY_BLOCK|FILTERED|PROHIBITED|QUOTA)/i
const NO_CONTINUE_RE = /(content safety filters|Prohibited Use|PROHIBITED_CONTENT|SAFETY_BLOCK|USER_CANCELED|prompt could not be submitted|quota|rate.?limit|429)/i
const MAX_STORE_ENTRIES = 200
const STOP_RESET_AFTER_MS = 5 * 60 * 1000
const TELEMETRY_TAIL_BYTES = 65536

const rootDir = path.join(__dirname, '..', '..')
const stateDir = path.join(rootDir, 'state')
const cfgPath = path.join(rootDir, 'agarmor.config.json')
const logPath = path.join(stateDir, 'logs', 'stop.jsonl')
const budgetPath = path.join(stateDir, 'stop-budget.json')
const stepsPath = path.join(stateDir, 'steps.json')
const healthPath = path.join(stateDir, 'session-health.json')
const telemetryPaths = [
  path.join(stateDir, 'logs', 'telemetry.jsonl'),
  path.join(rootDir, 'logs', 'telemetry.jsonl'),
]

const stripBom = (s) => String(s || '').replace(/^\uFEFF/, '')
const UUID_GLOBAL_RE = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi
const extractSessionUuid = (s) => {
  const m = String(s || '').match(UUID_GLOBAL_RE)
  return m && m.length ? m[m.length - 1].toLowerCase() : ''
}
const readJson = (p, d) => { try { return JSON.parse(stripBom(fs.readFileSync(p, 'utf8'))) } catch { return d } }
const writeJson = (p, v) => {
  const dir = path.dirname(p)
  const tmp = path.join(dir, `.${process.pid}.${Date.now()}.${crypto.randomBytes(4).toString('hex')}.tmp`)
  try {
    fs.mkdirSync(dir, { recursive: true })
    fs.writeFileSync(tmp, JSON.stringify(v))
    fs.renameSync(tmp, p)
  } catch {
    try { fs.rmSync(tmp, { force: true }) } catch {}
  }
}

const cfg = readJson(cfgPath, {})
const BUDGET = Number.isFinite(Number(cfg?.hook?.stopBudget)) ? Math.max(0, Number(cfg.hook.stopBudget)) : 1

function pruneBudget(store, maxEntries = MAX_STORE_ENTRIES) {
  const keys = Object.keys(store)
  if (keys.length <= maxEntries) return store
  keys.sort((a, b) => {
    const av = store[a]
    const bv = store[b]
    const at = (av && typeof av === 'object') ? Number(av.at || 0) : 0
    const bt = (bv && typeof bv === 'object') ? Number(bv.at || 0) : 0
    return bt - at
  })
  for (const k of keys.slice(maxEntries)) delete store[k]
  return store
}

function finishLocalSteps(ok) {
  try {
    const cfg = readJson(cfgPath, null)
    if (!cfg || !cfg.steps || cfg.steps.analogue !== true) return
    if (!fs.existsSync(stepsPath)) return
    const st = readJson(stepsPath, null)
    if (!st || !Array.isArray(st.steps) || !st.steps.length) return
    let changed = false
    const now = Date.now()
    const next = st.steps.map((item) => {
      if (item && item.status === 'in_progress') {
        changed = true
        return { ...item, status: ok ? 'done' : 'failed', ts: now }
      }
      return item
    })
    const hasOpen = next.some((item) => item && (item.status === 'in_progress' || item.status === 'pending'))
    const completedAt = hasOpen ? 0 : (Number(st.completedAt || 0) || now)
    if (changed || completedAt !== Number(st.completedAt || 0)) {
      writeJson(stepsPath, { ...st, updatedAt: now, completedAt, steps: next })
    }
  } catch {}
}

function readTailText(filePath, maxBytes = TELEMETRY_TAIL_BYTES) {
  let fd = null
  try {
    const size = fs.statSync(filePath).size
    if (!size) return ''
    const start = Math.max(0, size - maxBytes)
    const len = size - start
    const buf = Buffer.allocUnsafe(len)
    fd = fs.openSync(filePath, 'r')
    let read = 0
    while (read < len) {
      const n = fs.readSync(fd, buf, read, len - read, start + read)
      if (n <= 0) break
      read += n
    }
    let text = buf.subarray(0, read).toString('utf8')
    if (start > 0) {
      const nl = text.indexOf('\n')
      text = nl >= 0 ? text.slice(nl + 1) : ''
    }
    return text
  } catch {
    return ''
  } finally {
    if (fd !== null) { try { fs.closeSync(fd) } catch {} }
  }
}

function resolveTelemetryPath() {
  let best = ''
  let bestMtime = -1
  for (const p of telemetryPaths) {
    try {
      const st = fs.statSync(p)
      if (st.size > 0 && st.mtimeMs > bestMtime) {
        best = p
        bestMtime = st.mtimeMs
      }
    } catch {}
  }
  return best || telemetryPaths[0]
}

/** Read the hook payload from stdin; Windows shells may deliver it in the ANSI code page (GBK). */
function readPayload() {
  let buf = Buffer.alloc(0)
  try { buf = fs.readFileSync(0) } catch { return {} }
  for (const enc of ['utf-8', 'gbk']) {
    let text = ''
    try { text = stripBom(new TextDecoder(enc, { fatal: true }).decode(buf)) } catch { continue }
    if (!text) continue
    try {
      const j = JSON.parse(text)
      if (j && typeof j === 'object') return j
    } catch {}
  }
  return {}
}

let out = '{}'
let reason = ''
let note = ''
try {
  const ev = readPayload()
  reason = String(ev.terminationReason || '')
  const alreadyContinued = ev.continuationActive === true || Number(ev.executionNum || 0) > 0
  // conversationId is the project-level root id; transcriptPath's directory is the conversation scope.
  const tp = String(ev.transcriptPath || '')
  const conv = tp ? tp.replace(/[\\/][^\\/]*$/, '') : String(ev.conversationId || 'default')
  const cid = crypto.createHash('sha1').update(conv || 'default').digest('hex').slice(0, 12)
  const sessionUuid = extractSessionUuid(tp) || extractSessionUuid(ev.sessionId) || extractSessionUuid(ev.conversationId)
  const evSid = String(ev.sessionId || '').trim()
  const evCid = String(ev.conversationId || '').trim()
  const tpHash = tp ? crypto.createHash('sha1').update(tp).digest('hex').slice(0, 12) : ''
  // Prefer per-conversation identifiers (explicit sessionId or transcriptPath UUID) over project-shared conversationId.
  const telemetryMatchSet = new Set(
    (evSid || sessionUuid ? [evSid, sessionUuid] : [evCid])
      .filter(Boolean)
      .map((s) => s.toLowerCase()),
  )
  const errBlob = [reason, ev.errorMessage, ev.error, ev.message, ev.details].filter(Boolean).join(' ')
  const HARD_CLASSES = new Set(['A_HARD_BLOCK', 'B_PRE_FILTER', 'B_POST_FILTER'])
  let lastTelemetryClass = ''
  try {
    const tPath = resolveTelemetryPath()
    const tail = readTailText(tPath, TELEMETRY_TAIL_BYTES)
    const lines = tail ? tail.split(/\r?\n/) : []
    for (let i = lines.length - 1; i >= 0; i--) {
      const line = lines[i].trim()
      if (!line) continue
      let row = null
      try { row = JSON.parse(line) } catch { continue }
      if (!row || typeof row !== 'object') continue
      const rowTs = Date.parse(row.ts || 0)
      if (!Number.isFinite(rowTs) || Date.now() - rowTs > 30000) continue
      const rowSid = String(row.session_id || '').trim()
      if (rowSid && telemetryMatchSet.size > 0 && !telemetryMatchSet.has(rowSid.toLowerCase())) continue
      lastTelemetryClass = String(row.refusal_class || '')
      break
    }
  } catch {}
  if (!lastTelemetryClass) {
    try {
      const health = readJson(healthPath, {})
      const keys = [...new Set([evSid, sessionUuid, cid, tpHash, (evSid || sessionUuid) ? '' : evCid].filter(Boolean))]
      for (const k of keys) {
        const entry = health[k]
        if (entry && HARD_CLASSES.has(String(entry.lastClass || '')) && Date.now() - Number(entry.at || 0) <= 30000) {
          lastTelemetryClass = String(entry.lastClass)
          break
        }
      }
    } catch {}
  }
  const blockedByClass = HARD_CLASSES.has(lastTelemetryClass)
  const used = readJson(budgetPath, {})
  const cur = typeof used[cid] === 'number' ? { used: used[cid], at: 0 } : (used[cid] || { used: 0, at: 0 })
  const stale = cur.at > 0 && (Date.now() - cur.at > STOP_RESET_AFTER_MS)
  const effectiveUsed = stale ? 0 : cur.used

  if (NEVER_RE.test(reason) || NO_CONTINUE_RE.test(errBlob)) {
    note = 'hard-stop:' + reason
    finishLocalSteps(false)
  } else if (blockedByClass) {
    note = 'hard-stop-class:' + lastTelemetryClass
    finishLocalSteps(false)
  } else if (alreadyContinued) {
    note = 'already-continued'
    finishLocalSteps(true)
  } else if (!CONTINUE_RE.test(reason)) {
    note = 'not-transient:' + reason
    finishLocalSteps(true)
  } else if (effectiveUsed >= BUDGET) {
    note = 'budget'
    finishLocalSteps(false)
  } else {
    used[cid] = { used: effectiveUsed + 1, at: Date.now() }
    pruneBudget(used)
    writeJson(budgetPath, used)
    out = JSON.stringify({ decision: 'continue', reason: 'Transient transport interruption; retrying request.' })
    note = 'continue'
  }

  try {
    fs.mkdirSync(path.dirname(logPath), { recursive: true })
    fs.appendFileSync(logPath, JSON.stringify({ at: Date.now(), reason, note, act: out }) + '\n')
  } catch {}
} catch { /* {} */ }

process.stdout.write(out)
const t = setTimeout(() => { try { process.stdout.write('{}') } catch {} ; process.exit(0) }, 8000)
t.unref && t.unref()
