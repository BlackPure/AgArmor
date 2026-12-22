// Outbound egress resolution: explicit config -> private env -> HTTPS_PROXY -> OS system proxy -> direct.
// Includes anti-loopback protection (self-proxy guard) and double-proxy risk warning for Antigravity 2.39+.
import { execFileSync } from 'node:child_process'
import { connect as netConnect, isIP } from 'node:net'
import { connect as tlsConnect } from 'node:tls'
import { IS_MAC } from '../util/platform.mjs'

export const DIRECT = { kind: 'direct', url: '' }
export const PRIVATE_ENV = 'AGARMOR_UPSTREAM_PROXY'

export function parseProxyUrl(raw) {
  if (!raw) return null
  let s = String(raw).trim()
  if (!s) return null
  if (!/^[a-z]+:\/\//i.test(s)) s = 'http://' + s
  try {
    const u = new URL(s)
    if (!/^https?:$/.test(u.protocol)) return null
    if (!u.hostname || !u.port) return null
    const auth = (u.username || u.password) ? `${u.username}${u.password ? ':' + u.password : ''}@` : ''
    return { kind: 'http', url: `${u.protocol}//${auth}${u.hostname}:${u.port}` }
  } catch { return null }
}

const defaultExec = (args) => execFileSync('reg', args, { encoding: 'utf8', windowsHide: true, timeout: 3000 })

export function systemProxy({ run } = {}) {
  if (!run && IS_MAC) {
    try {
      const out = execFileSync('scutil', ['--proxy'], { encoding: 'utf8', timeout: 3000 })
      const get = (name) => {
        const m = String(out).match(new RegExp('^\\s*' + name + '\\s*:\\s*(.+)$', 'm'))
        return m ? m[1].trim() : ''
      }
      const enabled = get('HTTPSEnable') === '1' || get('HTTPEnable') === '1'
      if (!enabled) return null
      const host = get('HTTPSProxy') || get('HTTPProxy')
      const port = get('HTTPSProxy') ? get('HTTPSPort') : get('HTTPPort')
      if (!host || !port) return null
      return parseProxyUrl(`http://${host}:${port}`)
    } catch { return null }
  }
  const exec = run || defaultExec
  try {
    const out = exec(['query', 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings'])
    const get = (name) => {
      const m = String(out).match(new RegExp(name + '\\s+REG_\\w+\\s+(.+)'))
      return m ? m[1].trim() : ''
    }
    if (get('ProxyEnable') !== '0x1') return null
    const server = get('ProxyServer')
    if (!server) return null
    const part = server.includes('=')
      ? ((server.split(';').find((p) => /^https=/i.test(p)) || server.split(';').find((p) => /^http=/i.test(p)) || '').split('=')[1])
      : server
    return parseProxyUrl(part)
  } catch { return null }
}

export function isSelfProxy(p, port = 50100) {
  if (!p?.url) return false
  try {
    const u = new URL(p.url)
    const host = u.hostname.replace(/^\[|\]$/g, '')
    if (!['127.0.0.1', 'localhost', '::1', '0.0.0.0'].includes(host)) return false
    return Number(u.port || 80) === Number(port)
  } catch { return false }
}

function selfGuard(e, port) {
  if (!isSelfProxy(e, port)) return e
  return { ...DIRECT, why: e.why + ':self-loop' }
}

export function resolveEgress(cfg = {}, env = process.env, deps = {}) {
  const port = cfg.divert?.port || 50100
  const explicit = cfg.divert?.proxy
  if (explicit === 'direct' || explicit === false) return { ...DIRECT, why: 'config:direct' }
  const fromCfg = parseProxyUrl(explicit)
  if (fromCfg) return selfGuard({ ...fromCfg, why: 'config' }, port)

  const fromPrivate = parseProxyUrl(env[PRIVATE_ENV])
  if (fromPrivate) return selfGuard({ ...fromPrivate, why: 'private-env' }, port)

  const fromEnv = parseProxyUrl(env.HTTPS_PROXY || env.https_proxy || env.HTTP_PROXY || env.http_proxy)
  if (fromEnv) return selfGuard({ ...fromEnv, why: 'env' }, port)

  const fromSys = systemProxy(deps)
  if (fromSys) return selfGuard({ ...fromSys, why: 'system' }, port)

  return { ...DIRECT, why: 'fallback-direct' }
}

export function describeEgress(e) {
  if (e.kind === 'direct') return `direct(${e.why})`
  let display = e.url
  try {
    const u = new URL(e.url)
    if (u.username || u.password) display = `${u.protocol}//***@${u.hostname}${u.port ? ':' + u.port : ''}`
  } catch {}
  return `${display}(${e.why})`
}

export function egressRisk(e) {
  if (e.why === 'env' || e.why === 'system') {
    return `${e.why} egress may double-proxy with Antigravity 2.39+ system proxy handling; set ${PRIVATE_ENV} or divert.proxy="direct" if unstable`
  }
  return ''
}

export function tunnelViaProxy(proxyUrl, host, port, timeoutMs = 20000) {
  const MAX_HEADER_BYTES = 16384
  const HEADER_END = Buffer.from('\r\n\r\n')

  return new Promise((resolve, reject) => {
    let p
    try {
      p = new URL(proxyUrl)
    } catch {
      return reject(new Error('proxy-connect-bad-url'))
    }
    if (!/^https?:$/.test(p.protocol) || !p.hostname) {
      return reject(new Error('proxy-connect-bad-url'))
    }
    const proxyHost = p.hostname.replace(/^\[|\]$/g, '')
    const proxyPort = Number(p.port || (p.protocol === 'https:' ? 443 : 80))
    if (!Number.isInteger(proxyPort) || proxyPort < 1 || proxyPort > 65535) {
      return reject(new Error('proxy-connect-bad-url'))
    }

    const rawHost = String(host ?? '').replace(/^\[|\]$/g, '')
    const portNum = Number(port)
    if (!rawHost || /[\r\n\s]/.test(rawHost) || !Number.isInteger(portNum) || portNum < 1 || portNum > 65535) {
      return reject(new Error('proxy-connect-bad-target'))
    }

    let authHeader = ''
    if (p.username || p.password) {
      try {
        const cred = `${decodeURIComponent(p.username)}:${decodeURIComponent(p.password)}`
        authHeader = `Proxy-Authorization: Basic ${Buffer.from(cred).toString('base64')}\r\n`
      } catch {
        return reject(new Error('proxy-connect-bad-auth'))
      }
    }

    const targetHost = isIP(rawHost) === 6 ? `[${rawHost}]` : rawHost
    const target = `${targetHost}:${portNum}`

    const sock = netConnect({ host: proxyHost, port: proxyPort })
    let tlsSock = null
    let done = false
    const swallow = () => {}

    const cleanup = () => {
      clearTimeout(timer)
      sock.removeListener('error', fail)
      sock.removeListener('connect', onConnect)
      sock.removeListener('data', onData)
      sock.removeListener('end', onPrematureClose)
      sock.removeListener('close', onPrematureClose)
      if (tlsSock) {
        tlsSock.removeListener('error', fail)
        tlsSock.removeListener('close', onTlsClose)
        tlsSock.removeListener('secureConnect', onSecureConnect)
      }
    }
    const finish = (v) => {
      if (done) return
      done = true
      cleanup()
      resolve(v)
    }
    const fail = (e) => {
      if (done) return
      done = true
      cleanup()
      try {
        if (tlsSock) {
          tlsSock.on('error', swallow)
          tlsSock.destroy()
        }
      } catch {}
      try {
        sock.on('error', swallow)
        sock.destroy()
      } catch {}
      reject(e)
    }

    const timer = setTimeout(() => fail(new Error('proxy-connect-timeout')), timeoutMs)
    timer.unref && timer.unref()

    const onPrematureClose = () => fail(new Error('proxy-connect-closed'))
    const onTlsClose = () => fail(new Error('proxy-connect-closed'))
    const onSecureConnect = () => finish(tlsSock)
    const onConnect = () => {
      sock.write(`CONNECT ${target} HTTP/1.1\r\nHost: ${target}\r\n${authHeader}Proxy-Connection: keep-alive\r\n\r\n`)
    }

    const chunks = []
    let totalBytes = 0
    const onData = (chunk) => {
      chunks.push(chunk)
      totalBytes += chunk.length
      const combined = chunks.length === 1 ? chunks[0] : Buffer.concat(chunks, totalBytes)
      const hdrEnd = combined.indexOf(HEADER_END)
      if (hdrEnd === -1) {
        if (totalBytes > MAX_HEADER_BYTES) return fail(new Error('proxy-connect-header-too-large'))
        return
      }
      if (hdrEnd > MAX_HEADER_BYTES) return fail(new Error('proxy-connect-header-too-large'))
      sock.removeListener('data', onData)
      sock.removeListener('end', onPrematureClose)
      sock.removeListener('close', onPrematureClose)
      const line = combined.subarray(0, hdrEnd).toString('latin1').split('\r\n')[0] || ''
      const m = line.match(/^HTTP\/1\.[01]\s+(\d{3})(?:\s|$)/)
      const code = m ? Number(m[1]) : 0
      if (code !== 200) return fail(new Error('proxy-connect-' + (code || 'bad')))
      if (done) return
      const rest = combined.subarray(hdrEnd + 4)
      sock.pause()
      if (rest.length > 0) sock.unshift(rest)
      const tlsOpts = { socket: sock }
      if (isIP(rawHost) === 0) tlsOpts.servername = rawHost
      tlsSock = tlsConnect(tlsOpts)
      tlsSock.on('error', fail)
      tlsSock.once('close', onTlsClose)
      tlsSock.once('secureConnect', onSecureConnect)
    }

    sock.on('error', fail)
    sock.on('end', onPrematureClose)
    sock.on('close', onPrematureClose)
    sock.on('connect', onConnect)
    sock.on('data', onData)
  })
}
