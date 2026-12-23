// divert: start, stop, restart, or check the local routing proxy.
import { spawn, execFileSync } from 'node:child_process'
import { appendFileSync, mkdirSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { EXIT } from '../util/args.mjs'
import { log, localStamp } from '../util/log.mjs'
import { atomicWrite, readJson } from '../util/fs.mjs'
import { startDivert } from '../layers/divert.mjs'
import { status as ideStatus } from '../layers/ide.mjs'
import { listening, probeHttp } from '../probe/alive.mjs'
import { ROOT } from '../util/paths.mjs'
import { IS_MAC } from '../util/platform.mjs'

const pidFile = (cfg) => join(cfg.stateDir, 'divert.pid')
const wdPidFile = (cfg) => join(cfg.stateDir, 'watchdog.pid')
const readPid = (cfg) => Number(readJson(pidFile(cfg), {})?.pid || 0)
const readWdPid = (cfg) => Number(readJson(wdPidFile(cfg), {})?.pid || 0)

function alive(pid) {
  if (!pid) return false
  try { process.kill(pid, 0); return true } catch { return false }
}

/** Detached watchdog: keeps the local proxy alive across crashes without blocking the CLI. */
function ensureWatchdog(cfg) {
  if (IS_MAC) return // macOS is supervised by launchd KeepAlive
  const old = readWdPid(cfg)
  if (alive(old)) return
  const child = spawn(process.execPath, [join(ROOT, 'bin', 'agarmor.mjs'), 'divert', 'watchdog'], {
    detached: true, stdio: 'ignore', cwd: ROOT, windowsHide: true,
  })
  child.unref()
}

export async function ownDivertOn(cfg, port = Number(cfg.divert?.port || 0)) {
  if (!port || !listening(port).listening) return { ours: false, port }
  if (!alive(readPid(cfg))) return { ours: false, port }
  const http = await probeHttp(`http://127.0.0.1:${port}/__agarmor_alive`)
  return { ours: http.ok, port }
}

export async function stopDivert(cfg) {
  const pids = [...new Set([readPid(cfg), readWdPid(cfg)].filter(alive))]
  rmSync(pidFile(cfg), { force: true })
  rmSync(wdPidFile(cfg), { force: true })
  if (!pids.length) return false
  for (const pid of pids) { try { process.kill(pid) } catch {} }
  for (let i = 0; i < 30 && pids.some(alive); i++) await new Promise((r) => setTimeout(r, 100))
  return true
}

export async function run(cfg, { flags, opts, rest }) {
  const sub = rest[0] || 'status'

  if (sub === 'run') {
    // The proxy is a long-lived local daemon: one stray network error or closed stream must never
    // take the whole process down (uncaughtException default would exit Node).
    process.on('uncaughtException', (e) => { try { log.error('divert uncaughtException: ' + (e?.stack || e)) } catch {} })
    process.on('unhandledRejection', (e) => { try { log.error('divert unhandledRejection: ' + (e?.stack || e)) } catch {} })
    startDivert(cfg, { mode: opts.mode || cfg.divert.mode, port: Number(opts.port || cfg.divert.port) })
    return new Promise(() => {})
  }

  if (sub === 'start') {
    const port = Number(opts.port || cfg.divert.port)
    if (listening(port).listening) {
      const http = await probeHttp(`http://127.0.0.1:${port}/__agarmor_alive`)
      const pid = readPid(cfg)
      const portPid = (() => {
        if (!IS_MAC) return 0
        try {
          const out = execFileSync('lsof', ['-nP', `-iTCP:${port}`, '-sTCP:LISTEN', '-t'], { encoding: 'utf8', timeout: 10000 }).trim()
          return Number(out.split(/\s+/).filter(Boolean)[0]) || 0
        } catch { return 0 }
      })()
      const owner = (() => {
        const target = IS_MAC ? (portPid || pid) : pid
        if (!target) return ''
        try {
          return IS_MAC
            ? execFileSync('ps', ['-o', 'command=', '-p', String(target)], { encoding: 'utf8', timeout: 10000 })
            : execFileSync('powershell', [
                '-NoProfile', '-NonInteractive', '-Command',
                `[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false); Get-CimInstance Win32_Process -Filter 'ProcessId=${Number(pid)}' | Select-Object -ExpandProperty CommandLine`,
              ], { encoding: 'utf8', windowsHide: true })
        } catch { return '' }
      })()
      const targetPid = IS_MAC ? (portPid || pid) : pid
      const mine = Boolean(targetPid) && alive(targetPid) && owner.includes(ROOT)
      if (http.ok && mine) {
        if (flags.watchdog) ensureWatchdog(cfg)
        log.ok('divert already running on :' + port)
        return EXIT.OK
      }
      if (http.ok && !mine) {
        log.warn('Port ' + port + ' is owned by another copy of divert -> replacing with this installation')
        try {
          if (IS_MAC) {
            const out = execFileSync('lsof', ['-nP', `-iTCP:${port}`, '-sTCP:LISTEN', '-t'], { encoding: 'utf8', timeout: 10000 })
            for (const line of out.split('\n')) {
              const p = Number(line.trim())
              if (p && p !== pid) { try { process.kill(p) } catch {} }
            }
          } else {
            const out = execFileSync('netstat', ['-ano'], { encoding: 'utf8', windowsHide: true })
            const portRe = new RegExp(`:${Number(port)}(?:\\s|$)`)
            for (const line of out.split('\n')) {
              const cols = line.trim().split(/\s+/)
              if (!/LISTENING/i.test(line) || !portRe.test(cols[1] || '')) continue
              const p = Number(cols.pop())
              if (p && p !== pid) { try { process.kill(p) } catch {} }
            }
          }
        } catch {}
        await stopDivert(cfg)
        await new Promise((r) => setTimeout(r, 900))
      }
      if (!http.ok) {
        log.warn('Port ' + port + ' is occupied by a non-agarmor process')
        return EXIT.SKIP
      }
    }
    const args = [join(ROOT, 'bin', 'agarmor.mjs'), 'divert', 'run', '--port=' + port]
    if (opts.mode) args.push('--mode=' + opts.mode)
    const child = spawn(process.execPath, args, { detached: true, stdio: 'ignore', cwd: ROOT, windowsHide: true })
    child.unref()
    atomicWrite(pidFile(cfg), JSON.stringify({ pid: child.pid, at: Date.now(), port }))
    await new Promise((r) => setTimeout(r, 700))
    const ok = (await probeHttp(`http://127.0.0.1:${port}/__agarmor_alive`)).ok
    if (ok && flags.watchdog) ensureWatchdog(cfg)
    log[ok ? 'ok' : 'error']('divert ' + (ok ? 'started on :' + port : 'failed liveness check after start'))
    return ok ? EXIT.OK : EXIT.ACTION
  }

  if (sub === 'watchdog') {
    const old = readWdPid(cfg)
    if (old && old !== process.pid && alive(old)) {
      log.info('watchdog already running pid=' + old)
      return EXIT.OK
    }
    atomicWrite(wdPidFile(cfg), JSON.stringify({ pid: process.pid, at: Date.now() }))
    const intervalMs = Math.max(5000, Number(opts.interval || 15000))
    const logPath = join(cfg.logDir, 'watchdog.log')
    try { mkdirSync(cfg.logDir, { recursive: true }) } catch {}
    const wdLog = (m) => { try { appendFileSync(logPath, `${localStamp()} ${m}\n`) } catch {} }
    wdLog('WATCHDOG start interval=' + intervalMs + 'ms')

    const tick = async () => {
      try {
        const st = ideStatus(cfg)
        if (!st.local) return // asar already rolled back: do not resurrect the proxy
        const port = Number(cfg.divert?.port || 50100)
        const up = (await probeHttp(`http://127.0.0.1:${port}/__agarmor_alive`)).ok
        if (up) return
        wdLog(`WATCHDOG proxy down on :${port}, restarting...`)
        const child = spawn(process.execPath, [join(ROOT, 'bin', 'agarmor.mjs'), 'divert', 'start'], {
          detached: true, stdio: 'ignore', cwd: ROOT, windowsHide: true,
        })
        child.unref()
      } catch (e) {
        wdLog('WATCHDOG err: ' + (e?.message || e))
      }
    }
    const timer = setInterval(tick, intervalMs)
    for (const sig of ['SIGINT', 'SIGTERM']) {
      process.on(sig, () => {
        clearInterval(timer)
        try { rmSync(wdPidFile(cfg), { force: true }) } catch {}
        process.exit(0)
      })
    }
    return new Promise(() => {})
  }

  if (sub === 'stop') {
    await stopDivert(cfg)
    log.ok('divert stopped')
    return EXIT.OK
  }

  if (sub === 'restart') {
    await stopDivert(cfg)
    await new Promise((r) => setTimeout(r, 350))
    return run(cfg, { flags, opts, rest: ['start', ...rest.slice(1)] })
  }

  if (sub === 'status') {
    const port = cfg.divert.port
    const l = listening(port)
    const pid = readPid(cfg)
    const http = l.listening ? await probeHttp(`http://127.0.0.1:${port}/__agarmor_alive`) : { ok: false }
    if (flags.json) { console.log(JSON.stringify({ port, listening: l.listening, pid, http }, null, 2)); return l.listening ? EXIT.OK : EXIT.ACTION }
    log.raw(`divert ${l.listening ? 'LISTENING :' + port : 'down'}  pid=${pid || '-'}  alive=${http.ok}`)
    if (!l.listening) log.raw('Start with: agarmor divert start')
    return l.listening ? EXIT.OK : EXIT.ACTION
  }

  log.error('divert <start|stop|restart|status|run|watchdog>')
  return EXIT.FATAL
}
