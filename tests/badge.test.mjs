import { test } from 'node:test'
import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { openAsar } from '../src/host/asar/read.mjs'
import { injectBadge, MARK, BADGE_JS, badgeJs, badgeBlock, logoSrc, TARGET_ENTRY, TEXT, SOURCE } from '../src/layers/badge.mjs'
import { buildAsar } from './_helpers.mjs'

const asarWith = (main) => {
  const p = join(tmpdir(), 'badge-' + Date.now() + '-' + Math.random().toString(36).slice(2) + '.asar')
  writeFileSync(p, buildAsar({ packed: { [TARGET_ENTRY]: Buffer.from(main) } }))
  return openAsar(p)
}

test('badge: injects marker once idempotently', () => {
  const r1 = injectBadge(asarWith('console.log("main")\n'))
  assert.equal(r1.changed, true)
  const text = r1.override.toString('utf8')
  assert.ok(text.includes(MARK))
  assert.ok(text.includes('web-contents-created'))
  assert.ok(text.includes(TEXT))
  assert.equal(injectBadge(asarWith(text)).changed, false)
})

test('badge: fails cleanly when main.js is missing', () => {
  const p = join(tmpdir(), 'badge2-' + Date.now() + '.asar')
  writeFileSync(p, buildAsar({ packed: { '/x.js': Buffer.from('1') } }))
  const r = injectBadge(openAsar(p))
  assert.equal(r.ok, false)
  assert.equal(r.why, 'main-missing')
})

test('badge style: installer-style ink pill anchored next to Settings', () => {
  const js = badgeJs('')
  assert.match(js, /#agarmor-badge\{display:inline-flex/)
  assert.match(js, /background:linear-gradient\(135deg,#30302E,#111110\);color:#FFFFFF;border:1px solid #111110/)
  assert.match(js, /--card:#FFFFFF!important/)
  assert.doesNotMatch(js, /--ag-torn/)
  assert.match(js, /ag-dot/)
  assert.match(js, /findSettingsAnchor/)
  assert.match(js, /\.surface-composer/)
  assert.doesNotMatch(js, /#12b76a|#39FF14/)
})

test('badge click & cleanup: opens repository link and removes any legacy helper overlay', () => {
  const js = badgeJs('')
  assert.ok(js.includes(`const REPO_URL = ${JSON.stringify(SOURCE)}`))
  assert.match(js, /window\.open\(REPO_URL/)
  assert.match(js, /getElementById\('agarmor-helper-overlay'\)/)
  assert.doesNotMatch(js, /__agarmor_reframe|__agarmor_helper_status|injectAndSend|50102/)
})

test('theme & optional logo: applies installer light and neon skins and disables background logo by default', () => {
  const jsDefault = badgeJs('data:image/svg+xml;base64,AAAA')
  assert.match(jsDefault, /--background:#F7F7F4!important/)
  assert.match(jsDefault, /--card:#FFFFFF!important/)
  assert.match(jsDefault, /--primary:#1C1C1A!important/)
  assert.match(jsDefault, /color-scheme:light!important/)
  assert.match(jsDefault, /\.bg-sidebar \.agy-button-custom,\.bg-sidebar \.agy-sidebar-row\.bg-background\{background:#FFFFFF!important/)
  assert.match(jsDefault, /\.agy-inset-shell>\.absolute\.right-0\.z-50/)
  assert.match(jsDefault, /const LOGO_ON = false/)
  assert.doesNotMatch(jsDefault, /--ag-torn/)
  assert.doesNotMatch(jsDefault, /#agarmor-watermark.*z-index:-1/)
  const jsDark = badgeJs('data:image/svg+xml;base64,AAAA', { watermark: true, bg: '#0b1020', steps: true })
  assert.match(jsDark, /--background:#0B1020!important/)
  assert.match(jsDark, /color-scheme:dark!important/)
  assert.match(jsDark, /--card:#141E36!important/)
  assert.match(jsDark, /background:linear-gradient\(135deg,#7DA6FF,#EC9EC4\);color:#090E1C;border:1px solid #C8DCFF/)
  assert.match(jsDark, /border:1px solid rgba\(147,183,255,\.22\);box-shadow:none/)
  const jsLogo = badgeJs('data:image/svg+xml;base64,AAAA', { watermark: true, logo: true })
  assert.match(jsLogo, /const LOGO_ON = true/)
  assert.match(jsLogo, /pointer-events:none/)
  assert.match(jsLogo, /z-index:4/)
})

test('watermark logo: built-in SVG data URL is valid', () => {
  const src = logoSrc()
  assert.ok(src.startsWith('data:image/svg+xml;base64,'))
  assert.ok(src.length > 100)
})

test('compat export: BADGE_JS is a non-empty script string', () => {
  assert.equal(typeof BADGE_JS, 'string')
  assert.ok(BADGE_JS.includes('agarmor-badge'))
})

test('comfortaa UI font & rounded corners: injects @font-face, preserves monospace code blocks, widens font-src CSP, and attaches Win10 setShape', () => {
  const jsOn = badgeJs('', { font: true, rounded: true, port: 50100 })
  assert.match(jsOn, /@font-face\{font-family:'AgArmor Comfortaa'/)
  assert.match(jsOn, /http:\/\/127\.0\.0\.1:50100\/__agarmor_font\/Comfortaa-Regular\.ttf/)
  assert.match(jsOn, /code,pre,kbd,samp[\s\S]*--font-mono/)
  assert.match(jsOn, /#agarmor-win-frame\{position:fixed;inset:var\(--ag-frame-top,0px\) 0 0 0;pointer-events:none;z-index:2147483000;border-radius:16px;border:1px solid rgba\(17,17,16,\.16\);box-shadow:none\}/)
  const jsOff = badgeJs('', { font: false, rounded: false, port: 50100 })
  assert.doesNotMatch(jsOff, /AgArmor Comfortaa|__agarmor_font/)
  assert.match(jsOff, /const RND = false/)
  const r = injectBadge(asarWith('console.log("main")\n'), undefined, { font: true, rounded: true, port: 50100 })
  const mainOut = r.override.toString('utf8')
  assert.match(mainOut, /font-src/)
  assert.match(mainOut, /setShape/)
  assert.match(mainOut, /topClip/)
  assert.match(mainOut, /_agFrameX/)
  assert.match(mainOut, /__AGARMOR_RSZ__:start:/)
  assert.match(mainOut, /agarmor-badge v31/)
})

test('steps analogue widget: injects top-right draggable frosted steps card and connect-src CSP only when steps=true', () => {
  const jsOn = badgeJs('', { steps: true, port: 50100 })
  assert.match(jsOn, /const STEPS_ON = true/)
  assert.match(jsOn, /#agarmor-steps-card\{position:fixed;top:46px;right:16px/)
  assert.match(jsOn, /agarmor-steps-pos/)
  assert.match(jsOn, /ag-rsz-se/)
  assert.match(jsOn, /http:\/\/127\.0\.0\.1:50100\/__agarmor_steps/)
  const jsOff = badgeJs('', { steps: false, port: 50100 })
  assert.match(jsOff, /const STEPS_ON = false/)
  assert.doesNotMatch(jsOff, /#agarmor-steps-card\{/)
  const rOn = injectBadge(asarWith('console.log("main")\n'), undefined, { font: true, rounded: true, steps: true, port: 50100 })
  const outOn = rOn.override.toString('utf8')
  assert.match(outOn, /connect-src/)
  assert.match(outOn, /steps=1/)
  const rOff = injectBadge(asarWith('console.log("main")\n'), undefined, { font: true, rounded: true, steps: false, port: 50100 })
  const outOff = rOff.override.toString('utf8')
  assert.doesNotMatch(outOff, /connect-src/)
  assert.match(outOff, /steps=0/)
})

test('four Agy skins mirror the installer palettes', () => {
  const cases = [
    ['#f7f7f4', '#F7F7F4', '#FFFFFF', '#1C1C1A', 'light'],
    ['#121417', '#121417', '#1B1F24', '#DCE4EC', 'dark'],
    ['#0b1020', '#0B1020', '#141E36', '#93B7FF', 'dark'],
    ['#e8f7ef', '#E8F7EF', '#F6FBF8', '#9BE3C7', 'light'],
  ]
  for (const [bg, bgRule, card, primary, scheme] of cases) {
    const js = badgeJs('', { bg, steps: true })
    assert.ok(js.includes(`--background:${bgRule}!important`), bg)
    assert.ok(js.includes(`--card:${card}!important`), bg)
    assert.ok(js.includes(`--primary:${primary}!important`), bg)
    assert.ok(js.includes(`color-scheme:${scheme}!important`), bg)
    assert.doesNotThrow(() => new Function(js), bg)
  }
  const neon = badgeJs('', { bg: '#0b1020' })
  const night = badgeJs('', { bg: '#121417' })
  assert.ok(neon.includes('#7DA6FF') && !night.includes('#7DA6FF'))
  assert.ok(night.includes('#B9C3CD') && !neon.includes('#B9C3CD'))
})

test('badge syntax: generated renderer JS and main-process badgeBlock parse cleanly', () => {
  assert.doesNotThrow(() => new Function(badgeJs('', { watermark: true, font: true, rounded: true, steps: true, port: 50100 })))
  assert.doesNotThrow(() => new Function(badgeBlock({ watermark: true, font: true, rounded: true, steps: true, port: 50100 })))
})
