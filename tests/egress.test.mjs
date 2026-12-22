import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createServer as createTcpServer } from 'node:net'
import { parseProxyUrl, resolveEgress, systemProxy, describeEgress, isSelfProxy, egressRisk, tunnelViaProxy, DIRECT, PRIVATE_ENV } from '../src/layers/egress.mjs'

test('parseProxyUrl: accepts host:port and http(s) URLs, rejects socks/missing port', () => {
  assert.deepEqual(parseProxyUrl('127.0.0.1:7897'), { kind: 'http', url: 'http://127.0.0.1:7897' })
  assert.deepEqual(parseProxyUrl('http://127.0.0.1:7890'), { kind: 'http', url: 'http://127.0.0.1:7890' })
  assert.deepEqual(parseProxyUrl('https://proxy.local:8443'), { kind: 'http', url: 'https://proxy.local:8443' })
  assert.equal(parseProxyUrl('socks5://127.0.0.1:7891'), null)
  assert.equal(parseProxyUrl(''), null)
  assert.equal(parseProxyUrl(null), null)
  assert.equal(parseProxyUrl('127.0.0.1'), null, 'missing port should return null')
})

test('systemProxy: ProxyEnable=0 returns null', () => {
  const run = () => 'HKEY_CURRENT_USER\\...\\Internet Settings\n    ProxyEnable    REG_DWORD    0x0\n    ProxyServer    REG_SZ    127.0.0.1:7897\n'
  assert.equal(systemProxy({ run }), null)
})

test('systemProxy: reads ProxyServer when ProxyEnable=1', () => {
  const run = () => 'HKEY_CURRENT_USER\\...\\Internet Settings\n    ProxyEnable    REG_DWORD    0x1\n    ProxyServer    REG_SZ    127.0.0.1:7897\n'
  assert.deepEqual(systemProxy({ run }), { kind: 'http', url: 'http://127.0.0.1:7897' })
})

test('systemProxy: parses http=...;https=... formatted ProxyServer', () => {
  const run = () => 'ProxyEnable    REG_DWORD    0x1\n    ProxyServer    REG_SZ    http=127.0.0.1:7890;https=127.0.0.1:7891\n'
  assert.deepEqual(systemProxy({ run }), { kind: 'http', url: 'http://127.0.0.1:7891' })
})

test('systemProxy: reg query failure returns null without throwing', () => {
  const run = () => { throw new Error('no reg') }
  assert.equal(systemProxy({ run }), null)
})

test('resolveEgress precedence: config > private-env > HTTPS_PROXY > system proxy > direct', () => {
  const env = { HTTPS_PROXY: 'http://env:8080' }
  const sys = { run: () => 'ProxyEnable    REG_DWORD    0x1\n    ProxyServer    REG_SZ    sys:9090\n' }

  const byCfg = resolveEgress({ divert: { proxy: 'http://cfg:1234' } }, env, sys)
  assert.equal(byCfg.url, 'http://cfg:1234')
  assert.equal(byCfg.why, 'config')

  const byPrivate = resolveEgress({ divert: {} }, { [PRIVATE_ENV]: 'http://priv:7777', HTTPS_PROXY: 'http://env:8080' }, sys)
  assert.equal(byPrivate.url, 'http://priv:7777')
  assert.equal(byPrivate.why, 'private-env')

  const byEnv = resolveEgress({ divert: {} }, env, sys)
  assert.equal(byEnv.url, 'http://env:8080')
  assert.equal(byEnv.why, 'env')

  const bySys = resolveEgress({ divert: {} }, {}, sys)
  assert.equal(bySys.url, 'http://sys:9090')
  assert.equal(bySys.why, 'system')

  const none = resolveEgress({ divert: {} }, {}, { run: () => 'ProxyEnable    REG_DWORD    0x0\n' })
  assert.equal(none.kind, 'direct')
  assert.equal(none.why, 'fallback-direct')
})

test('isSelfProxy: detects loopback pointing at local divert port', () => {
  assert.equal(isSelfProxy({ url: 'http://127.0.0.1:50100' }), true)
  assert.equal(isSelfProxy({ url: 'http://localhost:50100' }), true)
  assert.equal(isSelfProxy({ url: 'http://127.0.0.1:7897' }), false)
  assert.equal(isSelfProxy({ url: 'http://example.com:50100' }), false)
  assert.equal(isSelfProxy({ url: '' }), false)
})

test('resolveEgress: degrades to direct when proxy points at self port', () => {
  const sys = { run: () => 'ProxyEnable    REG_DWORD    0x1\n    ProxyServer    REG_SZ    127.0.0.1:50100\n' }
  const r = resolveEgress({ divert: {} }, {}, sys)
  assert.equal(r.kind, 'direct')
  assert.equal(r.why, 'system:self-loop')

  const r2 = resolveEgress({ divert: {} }, { HTTPS_PROXY: 'http://127.0.0.1:50100' }, { run: () => '' })
  assert.equal(r2.kind, 'direct')
})

test('egressRisk: warns only on env/system egress, silent on config/private-env/direct', () => {
  assert.match(egressRisk({ kind: 'http', url: 'http://sys:1', why: 'system' }), /double-proxy/)
  assert.match(egressRisk({ kind: 'http', url: 'http://env:1', why: 'env' }), /double-proxy/)
  assert.equal(egressRisk({ kind: 'http', url: 'http://p:1', why: 'private-env' }), '')
  assert.equal(egressRisk({ kind: 'http', url: 'http://c:1', why: 'config' }), '')
  assert.equal(egressRisk({ ...DIRECT, why: 'fallback-direct' }), '')
})

test('resolveEgress: explicit direct is not overridden by env vars', () => {
  const r = resolveEgress({ divert: { proxy: 'direct' } }, { HTTPS_PROXY: 'http://env:8080' }, { run: () => '' })
  assert.deepEqual({ ...r }, { ...DIRECT, why: 'config:direct' })
})

test('describeEgress: formats egress route clearly and masks credentials', () => {
  assert.equal(describeEgress({ kind: 'direct', url: '', why: 'fallback-direct' }), 'direct(fallback-direct)')
  assert.equal(describeEgress({ kind: 'http', url: 'http://127.0.0.1:7897', why: 'system' }), 'http://127.0.0.1:7897(system)')
  assert.equal(describeEgress({ kind: 'http', url: 'http://alice:secret@127.0.0.1:7897', why: 'config' }), 'http://***@127.0.0.1:7897(config)')
})

test('parseProxyUrl: preserves basic auth credentials when present', () => {
  assert.deepEqual(parseProxyUrl('http://user:pass@127.0.0.1:8080'), { kind: 'http', url: 'http://user:pass@127.0.0.1:8080' })
})

test('tunnelViaProxy: rejects promptly when proxy closes connection before response headers', async () => {
  const srv = createTcpServer((sock) => { sock.end() })
  await new Promise((r) => srv.listen(0, '127.0.0.1', r))
  const port = srv.address().port
  const t0 = Date.now()
  try {
    await assert.rejects(
      () => tunnelViaProxy(`http://127.0.0.1:${port}`, 'example.com', 443, 3000),
      /proxy-connect-closed/,
    )
    assert.ok(Date.now() - t0 < 1500, 'must fail promptly instead of waiting for full timeout')
  } finally {
    srv.close()
  }
})

test('tunnelViaProxy: rejects non-200 status and oversized CONNECT headers', async () => {
  const srv = createTcpServer((sock) => {
    sock.once('data', () => {
      sock.write('HTTP/1.1 407 Proxy Authentication Required\r\n\r\n')
    })
  })
  await new Promise((r) => srv.listen(0, '127.0.0.1', r))
  try {
    await assert.rejects(
      () => tunnelViaProxy(`http://127.0.0.1:${srv.address().port}`, 'example.com', 443, 2000),
      /proxy-connect-407/,
    )
  } finally {
    srv.close()
  }

  const big = createTcpServer((sock) => {
    sock.once('data', () => {
      sock.write('HTTP/1.1 200 OK\r\nX-Pad: ' + 'A'.repeat(20000))
    })
  })
  await new Promise((r) => big.listen(0, '127.0.0.1', r))
  try {
    await assert.rejects(
      () => tunnelViaProxy(`http://127.0.0.1:${big.address().port}`, 'example.com', 443, 2000),
      /proxy-connect-header-too-large/,
    )
  } finally {
    big.close()
  }
})

test('tunnelViaProxy: sends Proxy-Authorization header and enforces timeout across TLS handshake', async () => {
  let seenReq = ''
  const srv = createTcpServer((sock) => {
    sock.once('data', (chunk) => {
      seenReq += chunk.toString('latin1')
      // Return 200 OK then stall TLS handshake intentionally
      sock.write('HTTP/1.1 200 Connection Established\r\n\r\n')
    })
  })
  await new Promise((r) => srv.listen(0, '127.0.0.1', r))
  const t0 = Date.now()
  try {
    await assert.rejects(
      () => tunnelViaProxy(`http://alice:s3cr3t@127.0.0.1:${srv.address().port}`, '2001:db8::1', 443, 250),
      /proxy-connect-timeout/,
    )
    assert.ok(Date.now() - t0 < 2000, 'timeout must cover stalled TLS handshake')
    assert.match(seenReq, /^CONNECT \[2001:db8::1\]:443 HTTP\/1\.1\r\n/)
    const expectedAuth = Buffer.from('alice:s3cr3t').toString('base64')
    assert.ok(seenReq.includes(`Proxy-Authorization: Basic ${expectedAuth}\r\n`))
  } finally {
    srv.close()
  }
})

test('tunnelViaProxy: rejects asynchronously for bad URL, scheme, target host/port, and malformed auth escapes', async () => {
  const cases = [
    ['not a url', 'example.com', 443, /proxy-connect-bad-url/],
    ['socks5://127.0.0.1:1080', 'example.com', 443, /proxy-connect-bad-url/],
    ['http://127.0.0.1:8080', 'example.com\r\nX-Injected: 1', 443, /proxy-connect-bad-target/],
    ['http://127.0.0.1:8080', 'example.com', 0, /proxy-connect-bad-target/],
    ['http://127.0.0.1:8080', 'example.com', 70000, /proxy-connect-bad-target/],
    ['http://bad%ZZ:pass@127.0.0.1:8080', 'example.com', 443, /proxy-connect-bad-auth/],
  ]
  for (const [proxyUrl, host, port, pattern] of cases) {
    let p
    assert.doesNotThrow(() => { p = tunnelViaProxy(proxyUrl, host, port, 1000) })
    await assert.rejects(() => p, pattern)
  }
})

test('tunnelViaProxy: rejects 4-digit status code and non-HTTP status lines with proxy-connect-bad', async () => {
  for (const reply of ['HTTP/1.1 2000 OK\r\n\r\n', 'NOTHTTP\r\n\r\n']) {
    const srv = createTcpServer((sock) => {
      sock.once('data', () => { sock.write(reply) })
    })
    await new Promise((r) => srv.listen(0, '127.0.0.1', r))
    try {
      await assert.rejects(
        () => tunnelViaProxy(`http://127.0.0.1:${srv.address().port}`, 'example.com', 443, 2000),
        /proxy-connect-bad/,
      )
    } finally {
      srv.close()
    }
  }
})

test('tunnelViaProxy: rejects promptly when proxy sends FIN immediately after 200 OK during TLS handshake', async () => {
  const srv = createTcpServer((sock) => {
    sock.once('data', () => {
      sock.write('HTTP/1.1 200 Connection Established\r\n\r\n')
      sock.end()
    })
  })
  await new Promise((r) => srv.listen(0, '127.0.0.1', r))
  const t0 = Date.now()
  try {
    await assert.rejects(
      () => tunnelViaProxy(`http://127.0.0.1:${srv.address().port}`, 'example.com', 443, 3000),
      /proxy-connect-closed|ECONNRESET|socket hang up|disconnected before secure TLS/i,
    )
    assert.ok(Date.now() - t0 < 1500, 'must reject promptly on clean FIN during TLS handshake')
  } finally {
    srv.close()
  }
})

test('tunnelViaProxy: forwards coalesced trailing bytes after CONNECT headers to TLS layer', async () => {
  const srv = createTcpServer((sock) => {
    sock.once('data', () => {
      // Coalesce 200 OK headers + invalid plaintext bytes into a single TCP write
      sock.write(Buffer.concat([
        Buffer.from('HTTP/1.1 200 Connection Established\r\n\r\n', 'latin1'),
        Buffer.from('NOT_A_TLS_RECORD_PAYLOAD_1234567890', 'latin1'),
      ]))
    })
  })
  await new Promise((r) => srv.listen(0, '127.0.0.1', r))
  const t0 = Date.now()
  try {
    await assert.rejects(
      () => tunnelViaProxy(`http://127.0.0.1:${srv.address().port}`, 'example.com', 443, 3000),
      (err) => !/proxy-connect-timeout/.test(err.message),
    )
    assert.ok(Date.now() - t0 < 1500, 'TLS layer must see coalesced bytes and fail promptly')
  } finally {
    srv.close()
  }
})

test('tunnelViaProxy: tears down sockets cleanly on timeout without unhandled errors', async () => {
  const serverSockets = []
  const srv = createTcpServer((sock) => {
    serverSockets.push(sock)
    sock.once('data', () => {
      sock.write('HTTP/1.1 200 Connection Established\r\n\r\n')
    })
  })
  await new Promise((r) => srv.listen(0, '127.0.0.1', r))
  try {
    await assert.rejects(
      () => tunnelViaProxy(`http://127.0.0.1:${srv.address().port}`, 'example.com', 443, 120),
      /proxy-connect-timeout/,
    )
    // Wait briefly to confirm peer sees closed connection and no unhandled error fires
    await new Promise((r) => setTimeout(r, 50))
    assert.ok(serverSockets.every((s) => s.destroyed || s.readableEnded))
  } finally {
    for (const s of serverSockets) s.destroy()
    srv.close()
  }
})
