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

const stateDir = path.join(__dirname, '..', '..', 'state')
const cfgPath = path.join(__dirname, '..', '..', 'agarmor.config.json')
const logPath = path.join(stateDir, 'logs', 'stop.jsonl')
const budgetPath = path.join(stateDir, 'stop-budget.json')
const stepsPath = path.join(stateDir, 'steps.json')
const telemetryPath = path.join(stateDir, 'logs', 'telemetry.jsonl')

const stripBom = (s) => String(s || '').replace(/^\uFEFF/, '')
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
  const errBlob = [reason, ev.errorMessage, ev.error, ev.message, ev.details].filter(Boolean).join(' ')
  let lastTelemetryClass = ''
  try {
    const lines = fs.readFileSync(telemetryPath, 'utf8').trim().split('\n')
    for (let i = lines.length - 1; i >= 0; i--) {
      const row = JSON.parse(lines[i])
      if (Date.now() - Date.parse(row.ts || 0) <= 30000) { lastTelemetryClass = String(row.refusal_class || ''); break }
    }
  } catch {}
  const blockedByClass = ['A_HARD_BLOCK', 'B_PRE_FILTER', 'B_POST_FILTER'].includes(lastTelemetryClass)
  const used = readJson(budgetPath, {})
  const cur = typeof used[cid] === 'number' ? { used: used[cid], at: 0 } : (used[cid] || { used: 0, at: 0 })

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
  } else if (cur.used >= BUDGET) {
    note = 'budget'
    finishLocalSteps(false)
  } else {
    used[cid] = { used: cur.used + 1, at: Date.now() }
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
