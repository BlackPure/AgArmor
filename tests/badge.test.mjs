import { test } from 'node:test'
import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { openAsar } from '../src/host/asar/read.mjs'
import { injectBadge, MARK, BADGE_JS, badgeJs, badgeBlock, logoSrc, themeKindOf, isLightThemeColor, TARGET_ENTRY, TEXT, SOURCE } from '../src/layers/badge.mjs'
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
  assert.match(js, /background:#FFFFFF;color:#171715;border:1px solid #2A3038/)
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
  assert.match(jsDefault, /--primary:#22272E!important/)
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
  assert.match(jsDark, /background:#141E36;color:#F2F6FF;border:1px solid #86A6E8/)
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
    ['#f7f7f4', '#F7F7F4', '#EFECE5', '#FFFFFF', '#22272E', '#171715', '#1E8E52', 'light'],
    ['#121417', '#121417', '#0D0F12', '#1B1F24', '#E8E6DF', '#F2F4F7', '#4ADE80', 'dark'],
    ['#0b1020', '#0B1020', '#080C18', '#141E36', '#93B7FF', '#F2F6FF', '#4ADE80', 'dark'],
    ['#16191e', '#16191E', '#111317', '#1E2228', '#CDE8D7', '#F2F4F7', '#4ADE80', 'dark'],
    ['#22272f', '#16191E', '#111317', '#1E2228', '#CDE8D7', '#F2F4F7', '#4ADE80', 'dark'],
    ['#c5e2d0', '#16191E', '#111317', '#1E2228', '#CDE8D7', '#F2F4F7', '#4ADE80', 'dark'],
    ['#385b50', '#16191E', '#111317', '#1E2228', '#CDE8D7', '#F2F4F7', '#4ADE80', 'dark'],
    ['#16261c', '#16191E', '#111317', '#1E2228', '#CDE8D7', '#F2F4F7', '#4ADE80', 'dark'],
    ['#111a17', '#16191E', '#111317', '#1E2228', '#CDE8D7', '#F2F4F7', '#4ADE80', 'dark'],
    ['#e8f7ef', '#16191E', '#111317', '#1E2228', '#CDE8D7', '#F2F4F7', '#4ADE80', 'dark'],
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
    assert.ok(!js.includes('body .agy-sidebar-row[data-selected=\\"true\\"]::before'), bg)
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
  assert.equal(themeKindOf('#16191e'), 'mint')
  assert.equal(isLightThemeColor('#16191e'), false)
  assert.equal(themeKindOf('#22272f'), 'mint')
  assert.equal(themeKindOf('#c5e2d0'), 'mint')
  assert.equal(themeKindOf('#385b50'), 'mint')
  assert.equal(themeKindOf('#16261c'), 'mint')
  assert.equal(themeKindOf('#111a17'), 'mint')
  assert.equal(themeKindOf('#E8F7EF'), 'mint')
  const light = badgeJs('', { bg: '#f7f7f4' })
  const neon = badgeJs('', { bg: '#0b1020' })
  const night = badgeJs('', { bg: '#121417' })
  const mint = badgeJs('', { bg: '#16191e' })
  const mintV4 = badgeJs('', { bg: '#22272f' })
  const mintV3b = badgeJs('', { bg: '#c5e2d0' })
  const mintV3 = badgeJs('', { bg: '#385b50' })
  const mintV2 = badgeJs('', { bg: '#16261c' })
  const mintPrev = badgeJs('', { bg: '#111a17' })
  const mintLegacy = badgeJs('', { bg: '#e8f7ef' })
  // Parameterized 1px outline system across neon, light, dark — zero leaked mint colors (#CDE8D7 / #E2F4E9)
  assert.ok(neon.includes('#86A6E8') && !night.includes('#86A6E8'))
  assert.ok(night.includes('#E8E6DF') && !neon.includes('#E8E6DF'))
  for (const [name, js, card, text, border, hoverBg, hoverBorder, kbdFg, swTrack, swThumb] of [
    ['neon', neon, '#141E36', '#F2F6FF', '#86A6E8', '#1C2A4A', '#A2BFF8', '#A2BFF8', '#93B7FF', '#090E1C'],
    ['light', light, '#FFFFFF', '#171715', '#2A3038', '#F1F0EA', '#121417', '#171715', '#22272E', '#FFFFFF'],
    ['dark', night, '#1B1F24', '#F2F4F7', '#E8E6DF', '#252B33', '#F7F7F4', '#E8E6DF', '#E8E6DF', '#121417'],
  ]) {
    assert.ok(js.includes(`body .agy-sidebar-row[data-selected=\\"true\\"],body .agy-sidebar-row[data-active=\\"true\\"],body .agy-sidebar-row[aria-current=\\"page\\"]{background:${card}!important;box-shadow:inset 0 0 0 1px ${border}!important;color:${text}!important`), name)
    assert.ok(js.includes(`body .agy-user-bubble,body .agy-user-bubble.bg-card{background:${card}!important;color:${text}!important;border:1px solid ${border}!important`), name)
    assert.ok(js.includes(`#agarmor-badge{display:inline-flex;align-items:center;gap:6px;padding:3px 11px;border-radius:999px;background:${card};color:${text};border:1px solid ${border};`), name)
    assert.ok(js.includes(`#agarmor-badge:hover{transform:translateY(-1px);background:${hoverBg};border-color:${hoverBorder};`), name)
    assert.ok(js.includes(`#agarmor-badge .ag-dot{width:6px;height:6px;border-radius:50%;background:${border};`), name)
    assert.ok(js.includes(`button.bg-primary:not(.rounded-full):not([role=\\"switch\\"]):hover,a.bg-primary:not(.rounded-full):hover,.agy-button-primary:not(.rounded-full):not([role=\\"switch\\"]):hover{background:${hoverBg}!important;border-color:${hoverBorder}!important}`), name)
    assert.ok(js.includes(`background:${card}!important;color:${kbdFg}!important;border:1px solid ${border}!important`), name)
    assert.ok(js.includes(`body button[role=\\"switch\\"][aria-checked=\\"true\\"],body [role=\\"switch\\"][aria-checked=\\"true\\"],body [role=\\"switch\\"][data-state=\\"checked\\"]{background:${swTrack}!important`), name)
    assert.ok(js.includes(`body [role=\\"switch\\"][aria-checked=\\"true\\"]>span,body [role=\\"switch\\"][data-state=\\"checked\\"]>span,body [role=\\"switch\\"][data-state=\\"checked\\"] [data-state=\\"checked\\"]{background:${swThumb}!important}`), name)
    assert.ok(!js.includes('#E2F4E9') && !js.includes('#CDE8D7'), name + ' must not leak mint tokens')
  }
  assert.ok(!light.includes('#252B33') && !neon.includes('#252B33'))
  assert.equal(mint, mintV4)
  assert.equal(mint, mintV3b)
  assert.equal(mint, mintV3)
  assert.equal(mint, mintV2)
  assert.equal(mint, mintPrev)
  assert.equal(mint, mintLegacy)
  assert.ok(mint.includes('color-scheme:dark!important'))
  assert.ok(mint.includes('mix-blend-mode:screen'))
  assert.ok(mint.includes('filter:none;'))
  assert.ok(mint.includes('--syntax-default-fg:#E8F0EB!important'))
  assert.ok(mint.includes('--syntax-string:#A7DFBC!important'))
  assert.ok(mint.includes('--editor-code-block-background:#111317!important'))
  assert.ok(mint.includes('.bg-sidebar,.agy-sidebar{background:#111317!important;color:#F2F4F7!important'))
  // v5 outline style: matte graphite #1E2228 + crisp 1px #CDE8D7 border + #F2F4F7 text (no large solid mint blocks)
  assert.ok(mint.includes('body .agy-sidebar-row[data-selected=\\"true\\"],body .agy-sidebar-row[data-active=\\"true\\"],body .agy-sidebar-row[aria-current=\\"page\\"]{background:#1E2228!important;box-shadow:inset 0 0 0 1px #CDE8D7!important;color:#F2F4F7!important'))
  assert.ok(!mint.includes('body .agy-sidebar-row[data-selected=\\"true\\"]::before'))
  assert.ok(mint.includes('body .agy-user-bubble,body .agy-user-bubble.bg-card{background:#1E2228!important;color:#F2F4F7!important;border:1px solid #CDE8D7!important'))
  assert.ok(mint.includes('#agarmor-badge{display:inline-flex;align-items:center;gap:6px;padding:3px 11px;border-radius:999px;background:#1E2228;color:#F2F4F7;border:1px solid #CDE8D7;'))
  assert.ok(mint.includes('#agarmor-badge .ag-dot{width:6px;height:6px;border-radius:50%;background:#CDE8D7;'))
  assert.ok(mint.includes('button.bg-primary:not(.rounded-full):not([role=\\"switch\\"]),a.bg-primary:not(.rounded-full),.agy-button-primary:not(.rounded-full):not([role=\\"switch\\"]){background:#1E2228!important;color:#F2F4F7!important;border:1px solid #CDE8D7!important;border-radius:12px!important}'))
  assert.ok(mint.includes('button.bg-primary.rounded-full,a.bg-primary.rounded-full,.agy-button-primary.rounded-full{background:#CDE8D7!important;color:#16191E!important;border:1px solid #B9DAC5!important}'))
  // Bug 1: pure neutral graphite service borders & no mint home-glow haze
  assert.ok(mint.includes('--border:rgba(255,255,255,.08)!important'))
  assert.ok(mint.includes('--card-border:rgba(255,255,255,.12)!important;--card-edge:rgba(255,255,255,.09)!important'))
  assert.ok(mint.includes('--home-glow:none!important'))
  assert.ok(mint.includes('body[data-agy-home-glow] .agy-sheet:has(.agy-home){background-image:none!important}'))
  assert.ok(!mint.includes('--border:rgba(205,232,215'))
  assert.ok(!mint.includes('--card-border:rgba(205,232,215'))
  assert.ok(!mint.includes('--card-edge:rgba(205,232,215'))
  // Bug 2 / v5: Ctrl shortcut keycaps & kbd are matte graphite #1E2228 with 1px #CDE8D7 border & #CDE8D7 text; th uses secondaryFg
  assert.ok(mint.includes('.agy-shortcut-keycap') && mint.includes('background:#1E2228!important;color:#CDE8D7!important;border:1px solid #CDE8D7!important'))
  assert.ok(mint.includes('th{background:#242931!important;color:#EDF1F5!important'))
  // Bug 3: Settings [role="switch"] checked thumb is dark graphite on mint track
  assert.ok(mint.includes('body button[role=\\"switch\\"][aria-checked=\\"true\\"],body [role=\\"switch\\"][aria-checked=\\"true\\"],body [role=\\"switch\\"][data-state=\\"checked\\"]{background:#CDE8D7!important'))
  assert.ok(mint.includes('body [role=\\"switch\\"][aria-checked=\\"true\\"]>span,body [role=\\"switch\\"][data-state=\\"checked\\"]>span,body [role=\\"switch\\"][data-state=\\"checked\\"] [data-state=\\"checked\\"]{background:#16191E!important}'))
  // Bug 4: light --secondary-foreground so "3 files changed" is readable on graphite cards
  assert.ok(mint.includes('--secondary:#242931!important;--secondary-foreground:#EDF1F5!important'))
  assert.ok(!mint.includes('#E8F7EF') && !mint.includes('color-scheme:light') && !mint.includes('#0D0F12') && !mint.includes('#385B50'))
  assert.ok(mint.includes('#CDE8D7') && !night.includes('#CDE8D7'))
})

test('badge syntax: generated renderer JS and main-process badgeBlock parse cleanly', () => {
  assert.doesNotThrow(() => new Function(badgeJs('', { watermark: true, font: true, rounded: true, steps: true, port: 50100 })))
  assert.doesNotThrow(() => new Function(badgeBlock({ watermark: true, font: true, rounded: true, steps: true, port: 50100 })))
})
