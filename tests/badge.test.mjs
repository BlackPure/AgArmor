import { test } from 'node:test'
import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { openAsar } from '../src/host/asar/read.mjs'
import { injectBadge, MARK, BADGE_JS, badgeJs, badgeBlock, logoSrc, themeKindOf, TARGET_ENTRY, TEXT, SOURCE } from '../src/layers/badge.mjs'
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
  assert.match(jsDefault, /body \.bg-sidebar \.agy-sidebar-raised\{background:#FFFFFF!important/)
  assert.match(jsDefault, /body \.bg-sidebar \.agy-button-custom:not\(\.agy-sidebar-raised\)\{background:transparent!important/)
  assert.match(jsDefault, /\.agy-inset-shell>\.absolute\.right-0\.z-50/)
  assert.doesNotMatch(jsDefault, /\.agy-inset-shell>\.absolute\.right-0\.z-50[^}]*border-bottom:1px/)
  assert.doesNotMatch(jsDefault, /\.agy-sheet,\.surface-glass/)
  assert.doesNotMatch(jsDefault, /\*:focus-visible/)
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
  assert.match(mainOut, /agarmor-badge v34/)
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

test('four Agy skins mirror the installer palettes with proper card contrast, code styling, and live steps dot CSS', () => {
  const cases = [
    ['#f7f7f4', '#F7F7F4', '#EFECE5', '#FFFFFF', '#1C1C1A', '#171715', '#1E8E52', 'light'],
    ['#121417', '#121417', '#0D0F12', '#1B1F24', '#DCE4EC', '#F2F4F7', '#4ADE80', 'dark'],
    ['#0b1020', '#0B1020', '#080C18', '#141E36', '#93B7FF', '#F2F6FF', '#4ADE80', 'dark'],
    ['#e8f7ef', '#E8F7EF', '#DCF1E6', '#F6FBF8', '#9BE3C7', '#11261E', '#1B9662', 'light'],
  ]
  for (const [bg, bgRule, shellRule, card, primary, text, ok, scheme] of cases) {
    const js = badgeJs('', { bg, steps: true })
    assert.ok(js.includes(`--background:${bgRule}!important`), bg)
    assert.ok(js.includes(`--shell:${shellRule}!important;--shell-canvas:${shellRule}!important`), bg)
    assert.ok(js.includes(`--card:${card}!important`), bg)
    assert.ok(js.includes(`--primary:${primary}!important`), bg)
    assert.ok(js.includes(`color-scheme:${scheme}!important`), bg)
    assert.ok(js.includes(`.text-card-foreground,.text-popover-foreground{color:${text}!important}`), bg)
    assert.ok(js.includes(`.ag-step-ic.st-done{color:${ok}}`), bg)
    assert.ok(js.includes(`#agarmor-steps-dot{width:6px;height:6px;border-radius:50%;flex:0 0 6px;background:${primary}`), bg)
    assert.ok(js.includes('.md-code-surface,pre:not(:has(>.md-code-surface)),[data-code-block]{background:'), bg)
    assert.ok(js.includes('pre:has(>.md-code-surface){background:transparent!important;border:none!important'), bg)
    assert.ok(js.includes('body .agy-user-bubble,body .agy-user-bubble.bg-card{background:'), bg)
    assert.ok(js.includes('body .agy-sidebar-row[data-selected=\\"true\\"]'), bg)
    assert.ok(js.includes('body .agy-sidebar-row[data-selected=\\"true\\"]::before'), bg)
    assert.ok(js.includes('body .agy-sheet[data-sheet-inset]{background:transparent!important;border:none!important'), bg)
    assert.ok(js.includes('body .surface-composer [data-lexical-editor]:focus-visible'), bg)
    assert.ok(js.includes('--syntax-keyword:'), bg)
    assert.ok(js.includes('.md-code-surface>:first-child{background:'), bg)
    assert.ok(js.indexOf('.bg-card,.bg-popover{') < js.indexOf('body .agy-user-bubble,body .agy-user-bubble.bg-card{'), bg)
    assert.doesNotThrow(() => new Function(js), bg)
  }
  assert.equal(themeKindOf('#fff'), 'light')
  assert.equal(themeKindOf('#000'), 'neon')
  assert.equal(themeKindOf('#121417'), 'dark')
  assert.equal(themeKindOf('#E8F7EF'), 'mint')
  const neon = badgeJs('', { bg: '#0b1020' })
  const night = badgeJs('', { bg: '#121417' })
  assert.ok(neon.includes('#7DA6FF') && !night.includes('#7DA6FF'))
  assert.ok(night.includes('#B4BFC9') && !neon.includes('#B4BFC9'))
})

test('badge syntax: generated renderer JS and main-process badgeBlock parse cleanly', () => {
  assert.doesNotThrow(() => new Function(badgeJs('', { watermark: true, font: true, rounded: true, steps: true, port: 50100 })))
  assert.doesNotThrow(() => new Function(badgeBlock({ watermark: true, font: true, rounded: true, steps: true, port: 50100 })))
})
