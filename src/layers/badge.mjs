// UI badge, 4-theme IDE skin (Light Ink-on-Paper / Dark Graphite / Neon Midnight / Soft Mint), Comfortaa UI font, Win10 rounded corners + 8-edge resize, and draggable Steps widget (v34).
import { readEntry } from '../host/asar/read.mjs'

export const MARK = '/* agarmor-badge v34 */'
export const OLD_MARKS = [
  '/* agarmor-badge v1 */', '/* agarmor-badge v2 */', '/* agarmor-badge v3 */', '/* agarmor-badge v4 */',
  '/* agarmor-badge v5 */', '/* agarmor-badge v6 */', '/* agarmor-badge v7 */', '/* agarmor-badge v8 */',
  '/* agarmor-badge v9 */', '/* agarmor-badge v10 */', '/* agarmor-badge v11 */', '/* agarmor-badge v12 */',
  '/* agarmor-badge v13 */', '/* agarmor-badge v14 */', '/* agarmor-badge v15 */', '/* agarmor-badge v16 */',
  '/* agarmor-badge v17 */', '/* agarmor-badge v18 */', '/* agarmor-badge v19 */', '/* agarmor-badge v20 */',
  '/* agarmor-badge v21 */', '/* agarmor-badge v22 */', '/* agarmor-badge v23 */', '/* agarmor-badge v24 */',
  '/* agarmor-badge v25 */', '/* agarmor-badge v26 */', '/* agarmor-badge v27 */', '/* agarmor-badge v28 */',
  '/* agarmor-badge v29 */', '/* agarmor-badge v30 */', '/* agarmor-badge v31 */', '/* agarmor-badge v32 */',
  '/* agarmor-badge v33 */',
]
export const TEXT = 'AgArmor'
export const SOURCE = 'https://github.com/BlackPure/AgArmor'
export const TARGET_ENTRY = '/dist/main.js'
export const HUB_RE = '^https?:\\\\/\\\\/127\\\\.0\\\\.0\\\\.1'

const SVG_WM = [
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 200" width="640" height="200">',
  '<defs><linearGradient id="ag-g" x1="0%" y1="0%" x2="100%" y2="100%">',
  '<stop offset="0%" stop-color="#8cb4ff"/><stop offset="56%" stop-color="#b8a4ff"/><stop offset="100%" stop-color="#f2a6c8"/>',
  '</linearGradient></defs>',
  '<path d="M98 38 L142 56 V96 C142 126 121 147 98 158 C75 147 54 126 54 96 V56 Z" fill="url(#ag-g)" fill-opacity="0.18" stroke="url(#ag-g)" stroke-width="5" stroke-linejoin="round"/>',
  '<text x="174" y="122" font-family="Segoe UI, system-ui, sans-serif" font-size="70" font-weight="800" fill="url(#ag-g)" letter-spacing="1.5">AgArmor</text>',
  '</svg>',
].join('')

/** Built-in vector emblem data URL (optional; disabled by default for a clean canvas). */
export function logoSrc() {
  return 'data:image/svg+xml;base64,' + Buffer.from(SVG_WM, 'utf8').toString('base64')
}

export function badgeOptsFrom(cfg) {
  const w = cfg?.watermark || {}
  return {
    watermark: w.enabled !== false,
    bg: typeof w.bg === 'string' && w.bg.trim() ? w.bg.trim() : '#f7f7f4',
    logo: w.logo === true,
    logoOpacity: typeof w.logoOpacity === 'number' ? w.logoOpacity : 0.08,
    font: w.font !== false,
    rounded: w.rounded !== false,
    steps: cfg?.steps?.analogue === true,
    port: Number(cfg?.divert?.port || 50100),
  }
}

export function badgeCfgSig(opts = {}) {
  const wm = opts.watermark !== false ? 1 : 0
  const bg = typeof opts.bg === 'string' && opts.bg.trim() ? opts.bg.trim() : '#f7f7f4'
  const logo = opts.logo === true ? 1 : 0
  const op = typeof opts.logoOpacity === 'number' ? opts.logoOpacity : 0.08
  const font = opts.font !== false ? 1 : 0
  const rounded = opts.rounded !== false ? 1 : 0
  const steps = opts.steps === true ? 1 : 0
  const port = Number(opts.port || 50100)
  return `/* agarmor-badge-cfg:wm=${wm};bg=${bg};logo=${logo};op=${op};font=${font};rnd=${rounded};steps=${steps};port=${port} */`
}

export function isLightThemeColor(bg) {
  const raw = String(bg || '').trim().replace(/^#/, '')
  let hex = raw
  if (/^[0-9a-f]{3}$/i.test(raw)) hex = raw.split('').map((c) => c + c).join('')
  if (!/^[0-9a-f]{6}$/i.test(hex)) return true
  const r = parseInt(hex.slice(0, 2), 16)
  const g = parseInt(hex.slice(2, 4), 16)
  const b = parseInt(hex.slice(4, 6), 16)
  return (0.299 * r + 0.587 * g + 0.114 * b) >= 128
}

const MINT_BGS = new Set(['#e8f7ef', '#eaf5ef', '#d5efe2', '#f4fbf7', '#dcf1e6'])

/** Theme family for a configured background hex: 'mint' | 'light' | 'dark' | 'neon'. */
export function themeKindOf(bg) {
  const raw = String(bg || '').trim().toLowerCase()
  const hex = /^#[0-9a-f]{3}$/.test(raw) ? '#' + raw.slice(1).split('').map((c) => c + c).join('') : raw
  if (MINT_BGS.has(hex)) return 'mint'
  if (hex === '#f7f7f4') return 'light'
  if (hex === '#121417') return 'dark'
  // Midnight blue and any other dark background keep the neon skin.
  return isLightThemeColor(hex) ? 'light' : 'neon'
}

export function isMintThemeColor(bg) {
  return themeKindOf(bg) === 'mint'
}


// v2.3.15: Unified 4-theme Agy (Antigravity IDE) skins mirroring AgArmor Control Center:
// light = Ink-on-Paper, dark = Obsidian Graphite, neon = Midnight Aurora, mint = Botanical Mint Frost.
// Seamless shell/sidebar/header canvas, inset main card with matching bottom fade, legible user bubbles,
// concentric composer frame with persistent resting border (no white focus box on Lexical), single-frame code blocks.
const SYN_LIGHT = {
  fg: '#1A1A18', comment: '#6E6A61', punct: '#5C5A54', prop: '#0F5C78', del: '#B83227', ins: '#1B7F4B',
  tag: '#166534', const: '#9A4614', num: '#9A4614', str: '#166B43', attr: '#7A4B00', builtin: '#0F5C78',
  op: '#6B21A8', var: '#1A1A18', attrVal: '#166B43', kw: '#6B21A8', fn: '#1D4ED8', cls: '#9A4614', regex: '#B83227',
}
const SYN_MINT = {
  fg: '#142D23', comment: '#567B6C', punct: '#456B5C', prop: '#146C53', del: '#A4392D', ins: '#167D52',
  tag: '#136B48', const: '#9A5416', num: '#9A5416', str: '#12704A', attr: '#7C5610', builtin: '#146C53',
  op: '#5B34A0', var: '#142D23', attrVal: '#12704A', kw: '#5B34A0', fn: '#1D5EA8', cls: '#9A5416', regex: '#A4392D',
}
const SYN_DARK = {
  fg: '#E6ECF2', comment: '#7C8794', punct: '#9AA5B1', prop: '#E6ECF2', del: '#F87171', ins: '#86EFAC',
  tag: '#FDBA74', const: '#FDBA74', num: '#FDBA74', str: '#86EFAC', attr: '#FCD34D', builtin: '#93C5FD',
  op: '#E8B4FF', var: '#E6ECF2', attrVal: '#86EFAC', kw: '#E8B4FF', fn: '#93C5FD', cls: '#FCD34D', regex: '#FDA4AF',
}
const SYN_NEON = {
  fg: '#E6EEFF', comment: '#7A90BA', punct: '#9BB0D8', prop: '#F2F6FF', del: '#FB7185', ins: '#86EFAC',
  tag: '#F2A6C8', const: '#FCD34D', num: '#FCD34D', str: '#99FFE4', attr: '#93B7FF', builtin: '#93B7FF',
  op: '#D6B4FF', var: '#F2F6FF', attrVal: '#99FFE4', kw: '#D6B4FF', fn: '#93B7FF', cls: '#F2A6C8', regex: '#F2A6C8',
}

const AGY_SKINS = {
  mint: { scheme: 'light', shell: '#DCF1E6', bg: '#E8F7EF', card: '#F6FBF8', glass: 'rgba(246,251,248,.92)', glassHi: 'rgba(255,255,255,.92)',
    text: '#11261E', text2: '#33594A', muted: '#527768', placeholder: '#64897A', ink: '#1B9662',
    accent1: '#B9EEDD', accent2: '#9BE3C7', accent3: '#78D4B2', accentSolid: '#9BE3C7', accentHover1: '#C6F3E4', accentHover2: '#A8EBD0', accentHover3: '#88DEC0',
    primaryFg: '#10261D', primaryBorder: '#5CC49E', link: '#1E7A56', focus: '#2B8A67', focusRing: 'rgba(43,138,103,.50)',
    border: 'rgba(20,58,42,.12)', borderCard: 'rgba(58,158,116,.26)', cardEdge: 'rgba(43,138,103,.24)', shadow: 'rgba(24,84,58,.13)', shadowSoft: 'rgba(75,184,142,.26)',
    sidebar1: '#DCF1E6', sidebar2: '#DCF1E6', sidebarFg: '#11261E', sideShadow: 'rgba(24,84,58,.08)',
    sidebarHover: 'rgba(43,138,103,.11)', sidebarHoverSolid: '#CCEAD9', sidebarActive: '#F6FBF8', sidebarActiveBorder: 'rgba(43,138,103,.32)',
    composerFrame: '#E1F4EA', composerBorder: 'rgba(43,138,103,.34)', composerFocus: '#1E7A56', composerRing: 'rgba(75,184,142,.22)',
    userBubbleBg: 'linear-gradient(135deg,#CFEFE0,#BCE9D5)', userBubbleFg: '#0E241C', userBubbleBorder: 'rgba(43,138,103,.40)',
    secondaryBg: '#D4EDE0', secondaryFg: '#11261E', mutedBg: '#DFEFE7', hoverBg: '#D2ECDF', activeBg: '#CCEAD9', activeBorder: '#1B9662', keyTint: 'rgba(75,184,142,.24)',
    codeBg: '#F0FAF5', codeHeadBg: '#E1F3EA', codeBorder: 'rgba(58,158,116,.24)', codeFg: '#142D23', inlineCodeBg: '#DCF1E6', inlineCodeFg: '#14382A', userCodeBg: 'rgba(16,38,29,.10)',
    dangerBg: '#FDEEEB', dangerFg: '#A4392D', dangerBorder: '#E4AFA4',
    selection: 'rgba(120,212,178,.45)', selectionFg: '#10261D', thumb: '#8CD9BA', track: 'rgba(58,158,116,.07)', thumbBorder: '#E8F7EF',
    glowA: 'rgba(155,227,199,.24)', glowB: 'rgba(123,218,181,.16)', glowC: 'rgba(255,255,255,.72)', ok: '#1B9662', warn: '#B88218', err: '#BA4336',
    stepHead1: '#F7FCF9', stepHead2: '#EBF7F1', waterBlend: 'multiply', waterGray: 'grayscale(1)', syn: SYN_MINT },
  light: { scheme: 'light', shell: '#EFECE5', bg: '#F7F7F4', card: '#FFFFFF', glass: 'rgba(255,255,255,.94)', glassHi: 'rgba(255,255,255,.98)',
    text: '#171715', text2: '#4A4842', muted: '#6E6A61', placeholder: '#8A867D', ink: '#1E8E52',
    accent1: '#30302E', accent2: '#1C1C1A', accent3: '#111110', accentSolid: '#1C1C1A', accentHover1: '#42423E', accentHover2: '#2B2B28', accentHover3: '#191917',
    primaryFg: '#FFFFFF', primaryBorder: '#111110', link: '#171715', focus: '#171715', focusRing: 'rgba(23,23,21,.40)',
    border: 'rgba(23,23,21,.10)', borderCard: 'rgba(17,17,16,.16)', cardEdge: 'rgba(23,23,21,.12)', shadow: 'rgba(23,23,21,.10)', shadowSoft: 'rgba(23,23,21,.14)',
    sidebar1: '#EFECE5', sidebar2: '#EFECE5', sidebarFg: '#171715', sideShadow: 'rgba(23,23,21,.06)',
    sidebarHover: 'rgba(23,23,21,.055)', sidebarHoverSolid: '#E5E2D9', sidebarActive: '#FFFFFF', sidebarActiveBorder: 'rgba(23,23,21,.14)',
    composerFrame: '#EAE8E1', composerBorder: 'rgba(23,23,21,.22)', composerFocus: '#1C1C1A', composerRing: 'rgba(23,23,21,.10)',
    userBubbleBg: 'linear-gradient(135deg,#ECEAE2,#E4E1D7)', userBubbleFg: '#171715', userBubbleBorder: 'rgba(23,23,21,.17)',
    secondaryBg: '#E9E7DF', secondaryFg: '#171715', mutedBg: '#EFEEE8', hoverBg: '#E6E4DC', activeBg: '#DFDDD4', activeBorder: '#1C1C1A', keyTint: 'rgba(23,23,21,.09)',
    codeBg: '#F1F0EA', codeHeadBg: '#E8E6DF', codeBorder: 'rgba(23,23,21,.13)', codeFg: '#1A1A18', inlineCodeBg: '#ECEBE5', inlineCodeFg: '#171715', userCodeBg: 'rgba(23,23,21,.08)',
    dangerBg: '#FDF1F0', dangerFg: '#A82A20', dangerBorder: '#E2ADA8',
    selection: 'rgba(48,48,46,.18)', selectionFg: '#111110', thumb: '#A5A197', track: 'rgba(23,23,21,.05)', thumbBorder: '#F7F7F4',
    glowA: 'rgba(234,230,218,.48)', glowB: 'rgba(255,255,255,.78)', glowC: 'rgba(224,220,210,.30)', ok: '#1E8E52', warn: '#B07219', err: '#B83227',
    stepHead1: '#FFFFFF', stepHead2: '#F6F5F0', waterBlend: 'multiply', waterGray: 'grayscale(1)', syn: SYN_LIGHT },
  dark: { scheme: 'dark', shell: '#0D0F12', bg: '#121417', card: '#1B1F24', glass: 'rgba(27,31,36,.92)', glassHi: 'rgba(255,255,255,.08)',
    text: '#F2F4F7', text2: '#B3BCC7', muted: '#808B98', placeholder: '#6E7885', ink: '#4ADE80',
    accent1: '#E8EEF4', accent2: '#B9C3CD', accent3: '#B4BFC9', accentSolid: '#DCE4EC', accentHover1: '#F5F8FB', accentHover2: '#CFD8E1', accentHover3: '#C4CED8',
    primaryFg: '#101215', primaryBorder: '#DCE4EC', link: '#DCE4EC', focus: '#CBD5E1', focusRing: 'rgba(203,213,225,.45)',
    border: 'rgba(255,255,255,.08)', borderCard: 'rgba(255,255,255,.12)', cardEdge: 'rgba(255,255,255,.09)', shadow: 'rgba(0,0,0,.44)', shadowSoft: 'rgba(0,0,0,.36)',
    sidebar1: '#0D0F12', sidebar2: '#0D0F12', sidebarFg: '#F2F4F7', sideShadow: 'rgba(0,0,0,.30)',
    sidebarHover: 'rgba(255,255,255,.055)', sidebarHoverSolid: '#171A1F', sidebarActive: '#1B1F26', sidebarActiveBorder: 'rgba(255,255,255,.12)',
    composerFrame: '#16191E', composerBorder: 'rgba(220,228,236,.24)', composerFocus: 'rgba(220,228,236,.58)', composerRing: 'rgba(220,228,236,.12)',
    userBubbleBg: 'linear-gradient(135deg,#282F38,#1F252C)', userBubbleFg: '#F5F7FA', userBubbleBorder: 'rgba(220,228,236,.22)',
    secondaryBg: '#22272D', secondaryFg: '#EDF1F5', mutedBg: 'rgba(255,255,255,.05)', hoverBg: '#272D35', activeBg: '#2E353E', activeBorder: '#DCE4EC', keyTint: 'rgba(220,228,236,.14)',
    codeBg: '#0D0F12', codeHeadBg: '#161A1F', codeBorder: 'rgba(255,255,255,.10)', codeFg: '#E6ECF2', inlineCodeBg: '#232830', inlineCodeFg: '#EDF1F5', userCodeBg: 'rgba(255,255,255,.10)',
    dangerBg: '#28181A', dangerFg: '#FCA5A5', dangerBorder: '#6A343B',
    selection: 'rgba(220,228,236,.26)', selectionFg: '#F2F4F7', thumb: '#5C6672', track: 'rgba(255,255,255,.04)', thumbBorder: '#121417',
    glowA: 'rgba(216,226,236,.065)', glowB: 'rgba(148,163,184,.055)', glowC: 'rgba(255,255,255,.035)', ok: '#4ADE80', warn: '#FBBF24', err: '#F87171',
    stepHead1: '#22272D', stepHead2: '#1B1F24', waterBlend: 'screen', waterGray: 'none', syn: SYN_DARK },
  neon: { scheme: 'dark', shell: '#080C18', bg: '#0B1020', card: '#141E36', glass: 'rgba(20,30,54,.92)', glassHi: 'rgba(255,255,255,.12)',
    text: '#F2F6FF', text2: '#AEC3EB', muted: '#8299C4', placeholder: '#6B82B0', ink: '#4ADE80',
    accent1: '#7DA6FF', accent2: '#AE9AFF', accent3: '#EC9EC4', accentSolid: '#93B7FF', accentHover1: '#95BCFF', accentHover2: '#C4B2FF', accentHover3: '#F5B4D4',
    primaryFg: '#090E1C', primaryBorder: '#C8DCFF', link: '#93B7FF', focus: '#84ADFF', focusRing: 'rgba(132,173,255,.55)',
    border: 'rgba(147,183,255,.14)', borderCard: 'rgba(147,183,255,.22)', cardEdge: 'rgba(147,183,255,.16)', shadow: 'rgba(4,8,20,.46)', shadowSoft: 'rgba(125,166,255,.26)',
    sidebar1: '#080C18', sidebar2: '#080C18', sidebarFg: '#F2F6FF', sideShadow: 'rgba(4,8,20,.36)',
    sidebarHover: 'rgba(147,183,255,.10)', sidebarHoverSolid: '#131B32', sidebarActive: '#1B284A', sidebarActiveBorder: 'rgba(147,183,255,.28)',
    composerFrame: '#10182C', composerBorder: 'rgba(147,183,255,.30)', composerFocus: '#84ADFF', composerRing: 'rgba(125,166,255,.20)',
    userBubbleBg: 'linear-gradient(135deg,#223460,#1A284C)', userBubbleFg: '#F2F6FF', userBubbleBorder: 'rgba(147,183,255,.36)',
    secondaryBg: '#17223E', secondaryFg: '#ECF2FF', mutedBg: 'rgba(147,183,255,.065)', hoverBg: 'rgba(147,183,255,.11)', activeBg: 'rgba(147,183,255,.17)', activeBorder: '#7DA6FF', keyTint: 'rgba(147,183,255,.20)',
    codeBg: '#090E1D', codeHeadBg: '#111A33', codeBorder: 'rgba(147,183,255,.20)', codeFg: '#E6EEFF', inlineCodeBg: '#192544', inlineCodeFg: '#DCE8FF', userCodeBg: 'rgba(147,183,255,.16)',
    dangerBg: '#2A162E', dangerFg: '#FFDCEB', dangerBorder: '#7B3A5C',
    selection: 'rgba(147,183,255,.30)', selectionFg: '#F2F6FF', thumb: '#5E82CF', track: 'rgba(147,183,255,.06)', thumbBorder: '#0B1020',
    glowA: 'rgba(125,166,255,.13)', glowB: 'rgba(242,166,200,.10)', glowC: 'rgba(174,154,255,.09)', ok: '#4ADE80', warn: '#FBBF24', err: '#FB7185',
    stepHead1: '#16203A', stepHead2: '#111A2E', waterBlend: 'screen', waterGray: 'none', syn: SYN_NEON },
}

export function agySkin(kind, logoOpacity = 0.08) {
  const P = AGY_SKINS[kind] || AGY_SKINS.neon
  const S = P.syn
  const synVars = [
    `--syntax-default-fg:${S.fg}!important;--syntax-comment:${S.comment}!important;--syntax-punctuation:${S.punct}!important;`,
    `--syntax-property:${S.prop}!important;--syntax-deleted:${S.del}!important;--syntax-inserted:${S.ins}!important;`,
    `--syntax-tag:${S.tag}!important;--syntax-constant:${S.const}!important;--syntax-number:${S.num}!important;`,
    `--syntax-string:${S.str}!important;--syntax-attr-name:${S.attr}!important;--syntax-builtin:${S.builtin}!important;`,
    `--syntax-operator:${S.op}!important;--syntax-variable:${S.var}!important;--syntax-attr-value:${S.attrVal}!important;`,
    `--syntax-keyword:${S.kw}!important;--syntax-function:${S.fn}!important;--syntax-class-name:${S.cls}!important;`,
    `--syntax-regex:${S.regex}!important;--code-foreground:${P.inlineCodeFg}!important;--editor-code-block-background:${P.codeBg}!important;`,
  ].join('')

  const wm = [
    ':root,html,body,.dark,.dark-theme,.theme-dark,.theme-light,.theme-standalone{',
    `--background:${P.bg}!important;--content:${P.bg}!important;--foreground:${P.text}!important;`,
    `--primary:${P.accentSolid}!important;--primary-foreground:${P.primaryFg}!important;--link:${P.link}!important;--ring:${P.focus}!important;`,
    `--cta:${P.accentSolid}!important;--cta-foreground:${P.primaryFg}!important;`,
    `--secondary:${P.secondaryBg}!important;--secondary-foreground:${P.secondaryFg}!important;`,
    `--accent:${P.activeBg}!important;--accent-foreground:${P.text}!important;`,
    `--popover:${P.card}!important;--popover-foreground:${P.text}!important;`,
    `--destructive:${P.dangerBg}!important;--destructive-foreground:${P.dangerFg}!important;`,
    `--error:${P.err}!important;--warning:${P.warn}!important;--success:${P.ok}!important;`,
    `--muted:${P.mutedBg}!important;--muted-foreground:${P.muted}!important;--placeholder:${P.placeholder}!important;`,
    `--sidebar:${P.shell}!important;--sidebar-foreground:${P.sidebarFg}!important;--sidebar-primary:${P.accentSolid}!important;--sidebar-primary-foreground:${P.primaryFg}!important;`,
    `--sidebar-secondary:${P.secondaryBg}!important;--sidebar-muted:${P.sidebarHover}!important;--sidebar-border:${P.border}!important;--sidebar-accent:${P.sidebarActive}!important;--sidebar-accent-foreground:${P.sidebarFg}!important;`,
    `--shell:${P.shell}!important;--shell-canvas:${P.shell}!important;--card:${P.card}!important;--card-foreground:${P.text}!important;--card-border:${P.borderCard}!important;--card-edge:${P.cardEdge}!important;`,
    `--border:${P.border}!important;--input:${P.composerBorder}!important;--glass:${P.glass}!important;`,
    `--glass-border:${P.borderCard}!important;--glass-highlight:${P.glassHi}!important;`,
    `--nux-focus-ring:${P.focusRing}!important;--focus-ring-color:${P.keyTint}!important;--focus-ring-offset-color:${P.bg}!important;`,
    `--onyx-frame:${P.composerFrame}!important;--onyx-well:${P.bg}!important;--onyx-raised:${P.card}!important;--onyx-selected:${P.sidebarActive}!important;--onyx-key:${P.keyTint}!important;`,
    `--home-glow:radial-gradient(circle at 50% 35%,${P.glowA},${P.glowB} 48%,transparent 74%)!important;`,
    `--editor-selection-background:${P.selection}!important;`,
    synVars,
    `color-scheme:${P.scheme}!important}`,
    // Unified outer shell canvas (sidebar + titlebar + top-right cluster share P.shell with zero seams)
    `html,body,.agy-shell,.agy-shell.bg-background,.agy-inset-shell{background:${P.shell}!important;color:${P.text}!important}`,
    `.agy-inset-shell{--shell-canvas:${P.shell}!important;--card-edge:${P.cardEdge}!important}`,
    `.agy-inset-shell>.absolute.right-0.z-50,.agy-inset-shell>.absolute.right-0.z-50 [class*="shell-canvas"],.agy-inset-shell [class*="shell-canvas"]{background:${P.shell}!important;color:${P.text}!important;border:none!important;box-shadow:none!important;filter:none!important;clip-path:none!important}`,
    // Inset sheet wrapper stays transparent (never a boxed dialog!); non-inset sheet takes P.bg
    'body .agy-sheet[data-sheet-inset]{background:transparent!important;border:none!important;border-radius:0!important;box-shadow:none!important}',
    `body .agy-sheet:not([data-sheet-inset]){background:${P.bg}!important;border:none!important;border-radius:0!important;box-shadow:none!important}`,
    'body .agy-sheet[data-sheet-inset] [data-main-content-header],body .agy-sheet[data-sheet-inset] [data-main-content-header]>*{background:transparent!important;border:none!important;box-shadow:none!important}',
    // Main workspace & side-panel inset cards share P.bg so native bottom scroll fades match pixel-for-pixel
    `body .agy-sheet[data-sheet-inset] [data-main-content-body],body .agy-inset-shell [data-side-panel-body]{background:${P.bg}!important;color:${P.text}!important}`,
    `body .agy-sheet[data-sheet-inset] [data-main-content-body]::after,body .agy-inset-shell [data-side-panel-body]::after{box-shadow:inset 0 0 0 1px ${P.cardEdge}!important}`,
    // Clean, seamless sidebar: flat P.shell background, raised card only on New Conversation, crisp row states
    `.bg-sidebar,.agy-sidebar{background:${P.shell}!important;color:${P.sidebarFg}!important;border-color:${P.border}!important;box-shadow:none!important;filter:none!important;clip-path:none!important}`,
    '.agy-inset-shell .bg-sidebar,.agy-inset-shell .agy-sidebar{border-right:none!important}',
    `.bg-sidebar>.h-px{background-color:${P.border}!important}`,
    `.bg-sidebar .text-foreground,.bg-sidebar .text-sidebar-foreground,.agy-sidebar .text-foreground{color:${P.sidebarFg}!important}`,
    `.bg-sidebar .text-secondary,.bg-sidebar .text-secondary-foreground,.agy-sidebar .text-secondary,.agy-sidebar .text-secondary-foreground{color:${P.text2}!important}`,
    `.bg-sidebar .text-muted-foreground,.agy-sidebar .text-muted-foreground{color:${P.muted}!important}`,
    `body .bg-sidebar .agy-sidebar-raised{background:${P.card}!important;color:${P.sidebarFg}!important;border:1px solid ${P.borderCard}!important;box-shadow:0 1px 2px ${P.sideShadow}!important}`,
    `body .bg-sidebar .agy-sidebar-raised:hover{background:${P.hoverBg}!important;border-color:${P.composerBorder}!important}`,
    `body .bg-sidebar .agy-button-custom:not(.agy-sidebar-raised){background:transparent!important;border:1px solid transparent!important;color:${P.sidebarFg}!important;box-shadow:none!important}`,
    `body .bg-sidebar .agy-button-custom:not(.agy-sidebar-raised):hover{background:${P.sidebarHover}!important}`,
    `body .agy-sidebar-row{background:transparent!important;border-color:transparent!important;color:${P.sidebarFg}!important;box-shadow:none!important;--row-bg:transparent!important}`,
    'body .agy-sidebar-row>a.agy-button-custom,body .agy-sidebar-row>a.agy-button-custom:hover{background:transparent!important;border-color:transparent!important;box-shadow:none!important}',
    `body .agy-sidebar-row:hover{background:${P.sidebarHover}!important;--row-bg:${P.sidebarHoverSolid}!important}`,
    `body .agy-sidebar-row[data-selected="true"],body .agy-sidebar-row[data-active="true"],body .agy-sidebar-row[aria-current="page"]{background:${P.sidebarActive}!important;box-shadow:inset 0 0 0 1px ${P.sidebarActiveBorder}!important;color:${P.sidebarFg}!important;font-weight:600!important;--row-bg:${P.sidebarActive}!important}`,
    `body .agy-sidebar-row[data-selected="true"]::before,body .agy-sidebar-row[data-active="true"]::before,body .agy-sidebar-row[aria-current="page"]::before{content:"";position:absolute;left:1.5px;top:7px;bottom:7px;width:2.5px;border-radius:999px;background:${P.activeBorder};pointer-events:none;z-index:2}`,
    `.bg-sidebar-secondary,.bg-sidebar .bg-secondary{background:${P.secondaryBg}!important;color:${P.secondaryFg}!important}`,
    // Floating surfaces: popovers, menus, dialogs, toasts (never .agy-sheet!)
    '.surface-glass,.files-changed-header,[role="dialog"],[role="menu"],[role="listbox"],.agy-overlay,.agy-dialog,.agy-toast,.agy-tip-card,',
    `[data-radix-popper-content-wrapper]>[data-side],[role="combobox"]>[data-radix-popper-content-wrapper]>[data-side],[data-radix-select-content]{background:${P.card}!important;color:${P.text}!important;border:1px solid ${P.borderCard}!important;`,
    `border-radius:16px!important;box-shadow:0 12px 32px ${P.shadow}!important;filter:none!important;clip-path:none!important}`,
    `[role="menuitem"][data-highlighted],[role="option"][data-highlighted],[role="menuitem"]:hover,[role="option"]:hover{background:${P.hoverBg}!important;color:${P.text}!important}`,
    `.surface-glass .text-foreground,[role="dialog"] .text-foreground,[role="menu"] .text-foreground{color:${P.text}!important}`,
    `.surface-glass .text-secondary,.surface-glass .text-secondary-foreground,[role="dialog"] .text-secondary,[role="menu"] .text-secondary{color:${P.text2}!important}`,
    `.surface-glass .text-muted-foreground,[role="dialog"] .text-muted-foreground,[role="menu"] .text-muted-foreground{color:${P.muted}!important}`,
    // Utility surface tokens BEFORE user-bubble and composer overrides so specific components always win
    `.bg-card,.bg-popover{background-color:${P.card}!important;color:${P.text}!important;border-color:${P.borderCard}!important}`,
    `.bg-secondary{background-color:${P.secondaryBg}!important;color:${P.secondaryFg}!important;border-color:${P.borderCard}!important}`,
    `.bg-muted{background-color:${P.mutedBg}!important;color:${P.text2}!important}`,
    `.text-primary-foreground{color:${P.primaryFg}!important}`,
    `.text-card-foreground,.text-popover-foreground{color:${P.text}!important}`,
    `.text-muted-foreground{color:${P.muted}!important}`,
    // User prompt bubble: single crisp frame, high-contrast (>12:1) text in every theme
    'body .agy-user-bubble-frame{background:transparent!important;padding:0!important;border:none!important;border-radius:16px!important;box-shadow:none!important}',
    `body .agy-user-bubble,body .agy-user-bubble.bg-card{background:${P.userBubbleBg}!important;color:${P.userBubbleFg}!important;border:1px solid ${P.userBubbleBorder}!important;border-radius:16px!important;box-shadow:0 4px 14px -4px ${P.shadow}!important;clip-path:none!important}`,
    `body .agy-user-bubble .text-foreground,body .agy-user-bubble .text-secondary,body .agy-user-bubble .text-secondary-foreground,body .agy-user-bubble .text-muted-foreground,body .agy-user-bubble p,body .agy-user-bubble span,body .agy-user-bubble div,body .agy-user-bubble a{color:${P.userBubbleFg}!important}`,
    `body .agy-user-bubble code{background:${P.userCodeBg}!important;border:1px solid ${P.userBubbleBorder}!important;color:${P.userBubbleFg}!important}`,
    // Composer: concentric 18px/16px radii, persistent visible resting border (survives Esc), smooth focus-within glow, zero white inner outline
    `body .surface-composer{background:${P.composerFrame}!important;color:${P.text}!important;border:1px solid ${P.composerBorder}!important;border-radius:18px!important;padding:1px!important;`,
    `box-shadow:0 8px 24px -6px ${P.shadow}!important;filter:none!important;clip-path:none!important;transition:border-color .16s ease,box-shadow .16s ease!important}`,
    `body .surface-composer:focus-within{border-color:${P.composerFocus}!important;box-shadow:0 10px 28px -6px ${P.shadow},0 0 0 2px ${P.composerRing}!important}`,
    `body .surface-composer>.surface-composer-card,body .surface-composer:focus-within>.surface-composer-card{background:${P.card}!important;color:${P.text}!important;border:none!important;border-radius:16px!important;`,
    'backdrop-filter:none!important;-webkit-backdrop-filter:none!important;box-shadow:none!important}',
    `body .surface-composer [data-lexical-editor],body .surface-composer textarea,body .surface-composer input{color:${P.text}!important;caret-color:${P.focus}!important;outline:none!important;box-shadow:none!important}`,
    'body .surface-composer [data-lexical-editor]:focus,body .surface-composer [data-lexical-editor]:focus-visible,body .surface-composer [contenteditable]:focus,body .surface-composer [contenteditable]:focus-visible,body .surface-composer textarea:focus,body .surface-composer textarea:focus-visible,body .surface-composer input:focus,body .surface-composer input:focus-visible{outline:none!important;box-shadow:none!important}',
    `body .surface-composer [data-placeholder],body .surface-composer ::placeholder{color:${P.placeholder}!important;opacity:1!important}`,
    `body .surface-composer .text-foreground{color:${P.text}!important}`,
    `body .surface-composer .text-secondary,body .surface-composer .text-secondary-foreground{color:${P.text2}!important}`,
    `body .surface-composer .text-muted-foreground{color:${P.muted}!important}`,
    `body .agy-scroll-bottom{background:${P.card}!important;color:${P.text}!important;border:1px solid ${P.borderCard}!important;box-shadow:0 6px 18px ${P.shadow}!important}`,
    '.files-changed-header{padding-top:8px!important;padding-bottom:8px!important}',
    `button.bg-primary,a.bg-primary,.agy-button-primary{background:linear-gradient(135deg,${P.accent1},${P.accent3})!important;color:${P.primaryFg}!important;border:1px solid ${P.primaryBorder}!important}`,
    'button.bg-primary:not(.rounded-full),a.bg-primary:not(.rounded-full),.agy-button-primary:not(.rounded-full){border-radius:12px!important}',
    `button.bg-primary:hover,a.bg-primary:hover,.agy-button-primary:hover{filter:brightness(1.03);background:linear-gradient(135deg,${P.accentHover1},${P.accentHover3})!important}`,
    // Single-frame code blocks (no double border around .md-code-surface inside <pre>) + clean syntax readability
    'pre:has(>.md-code-surface){background:transparent!important;border:none!important;border-radius:0!important;padding:0!important;box-shadow:none!important}',
    `.md-code-surface,pre:not(:has(>.md-code-surface)),[data-code-block]{background:${P.codeBg}!important;border:1px solid ${P.codeBorder}!important;border-radius:12px!important;color:${P.codeFg}!important;overflow:hidden!important}`,
    `.md-code-surface>:first-child{background:${P.codeHeadBg}!important;border-bottom:1px solid ${P.codeBorder}!important;color:${P.text2}!important}`,
    'code[class*="language-"],pre[class*="language-"]{text-shadow:none!important}',
    `:not(pre)>code{background:${P.inlineCodeBg}!important;color:${P.inlineCodeFg}!important;border:1px solid ${P.border}!important;border-radius:6px!important;padding:1px 5px!important}`,
    `blockquote{border-left:3px solid ${P.activeBorder}!important;background:${P.mutedBg}!important;color:${P.text2}!important;border-radius:0 10px 10px 0!important}`,
    `hr{border-color:${P.border}!important}`,
    `kbd{background:${P.secondaryBg}!important;color:${P.text}!important;border:1px solid ${P.borderCard}!important;border-radius:6px!important}`,
    `table{border-color:${P.border}!important}th{background:${P.secondaryBg}!important;color:${P.text}!important;border-color:${P.border}!important}td{border-color:${P.border}!important}`,
    `a:not(.agy-button):not(.bg-primary){color:${P.link}}`,
    `::selection{background:${P.selection}!important;color:${P.selectionFg}!important}`,
    // Refined keyboard focus indicator on controls only (never hijacks contenteditable / text editor)
    `:is(button,a,[role="button"],select):focus-visible:not(.no-focus-ring){outline:2px solid ${P.focusRing}!important;outline-offset:2px!important}`,
    `*{scrollbar-width:thin;scrollbar-color:${P.thumb} transparent}::-webkit-scrollbar{width:8px;height:8px}`,
    `::-webkit-scrollbar-track{background:${P.track}!important}`,
    `::-webkit-scrollbar-thumb{background:${P.thumb}!important;border:2px solid ${P.thumbBorder};background-clip:padding-box;border-radius:8px}`,
    `.bg-sidebar ::-webkit-scrollbar-thumb{border-color:${P.shell}}.surface-composer ::-webkit-scrollbar-thumb,[role="dialog"] ::-webkit-scrollbar-thumb{border-color:${P.card}}`,
    '#agarmor-watermark{position:fixed;left:0;top:0;display:flex;align-items:center;justify-content:center;',
    `pointer-events:none;z-index:4;user-select:none;transition:none;overflow:hidden;mix-blend-mode:${P.waterBlend}}`,
    `#agarmor-watermark img{width:min(420px,42vw);max-width:100%;max-height:100%;height:auto;filter:${P.waterGray};`,
    `opacity:${logoOpacity};image-rendering:auto}`,
  ].join('')

  const steps = [
    '@keyframes agPulse{0%,100%{opacity:1;transform:scale(1)}50%{opacity:.45;transform:scale(.82)}}',
    '#agarmor-steps-card{position:fixed;top:46px;right:16px;width:268px;max-width:calc(100vw - 32px);z-index:2147482999;-webkit-app-region:no-drag;',
    `border-radius:16px;background:${P.glass};backdrop-filter:blur(14px);-webkit-backdrop-filter:blur(14px);color:${P.text};border:1px solid ${P.borderCard};`,
    `box-shadow:0 10px 28px ${P.shadow};font-size:11.5px;line-height:1.35;overflow:hidden;display:none}`,
    '#agarmor-steps-card.ag-show{display:block}',
    `#agarmor-steps-card.ag-dragging{opacity:.97;box-shadow:0 14px 34px ${P.shadow}}`,
    '#agarmor-steps-head{display:flex;align-items:center;gap:7px;padding:8px 11px;cursor:grab;user-select:none;touch-action:none;',
    `border-bottom:1px solid ${P.border}!important;background:linear-gradient(180deg,${P.stepHead1},${P.stepHead2})}`,
    `#agarmor-steps-dot{width:6px;height:6px;border-radius:50%;flex:0 0 6px;background:${P.accentSolid};box-shadow:0 0 0 2px ${P.keyTint}}`,
    '#agarmor-steps-card.ag-dragging #agarmor-steps-head{cursor:grabbing}',
    '#agarmor-steps-card.ag-collapsed #agarmor-steps-head{border-bottom:none}',
    `#agarmor-steps-title{flex:1;font-weight:700;font-size:11px;letter-spacing:.25px;color:${P.text};white-space:nowrap;overflow:hidden;text-overflow:ellipsis}`,
    `#agarmor-steps-head .ag-sbtn{background:transparent;border:none;color:${P.text2};cursor:pointer;padding:1px 5px;border-radius:8px;font-size:11px;line-height:1.2}`,
    `#agarmor-steps-head .ag-sbtn:hover{background:${P.activeBg};color:${P.text}}`,
    `#agarmor-steps-list{list-style:none;margin:0;padding:6px 10px 8px;max-height:260px;overflow-y:auto;display:flex;flex-direction:column;gap:4px;scrollbar-width:thin;scrollbar-color:${P.thumb} transparent}`,
    '#agarmor-steps-list::-webkit-scrollbar{width:5px}',
    `#agarmor-steps-list::-webkit-scrollbar-thumb{background:${P.thumb};border-radius:4px}`,
    `#agarmor-steps-card.ag-all-done{border-color:${P.ok}}`,
    `#agarmor-steps-card.ag-all-done #agarmor-steps-dot{background:${P.ok}!important;box-shadow:0 0 0 3px ${P.keyTint}}`,
    '#agarmor-steps-card.ag-collapsed #agarmor-steps-list{display:none}',
    '.ag-step-item{display:flex;align-items:center;gap:7px;min-height:18px}',
    '.ag-step-ic{width:13px;height:13px;flex:0 0 13px;display:inline-flex;align-items:center;justify-content:center;font-size:10px;font-weight:700}',
    `.ag-step-ic.st-done{color:${P.ok}}`,
    `.ag-step-ic.st-in_progress::before{content:"";width:7px;height:7px;border-radius:50%;background:${P.accentSolid};box-shadow:0 0 0 3px ${P.keyTint};animation:agPulse 1.3s ease-in-out infinite}`,
    `.ag-step-ic.st-pending::before{content:"";width:6px;height:6px;border-radius:50%;border:1.5px solid ${P.muted}}`,
    `.ag-step-ic.st-failed{color:${P.err}}`,
    `.ag-step-ic.st-skipped{color:${P.muted}}`,
    `.ag-step-txt{flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:${P.text}}`,
    `.ag-step-item.st-done .ag-step-txt{color:${P.text2}}`,
    `.ag-step-item.st-in_progress .ag-step-txt{color:${P.text};font-weight:600}`,
  ].join('')

  const pill = [
    '#agarmor-badge{display:inline-flex;align-items:center;gap:6px;padding:3px 11px;border-radius:999px;',
    `background:linear-gradient(135deg,${P.accent1},${P.accent3});color:${P.primaryFg};border:1px solid ${P.primaryBorder};`,
    'font:700 11.5px/1.4 system-ui,"Segoe UI",sans-serif;letter-spacing:.4px;cursor:pointer;user-select:none;',
    `box-shadow:0 3px 12px ${P.shadowSoft};`,
    'transition:transform .16s ease,box-shadow .16s ease}',
    `#agarmor-badge:hover{transform:translateY(-1px);background:linear-gradient(135deg,${P.accentHover1},${P.accentHover3});box-shadow:0 5px 16px ${P.shadowSoft}}`,
    `#agarmor-badge .ag-dot{width:6px;height:6px;border-radius:50%;background:${P.primaryFg};box-shadow:0 0 0 2px ${P.keyTint}}`,
    '#agarmor-win-frame{position:fixed;inset:var(--ag-frame-top,0px) 0 0 0;pointer-events:none;z-index:2147483000;border-radius:16px;',
    `border:1px solid ${P.borderCard};box-shadow:none}`,
    `.ag-rsz:hover{background:${P.keyTint}!important}`,
  ].join('')

  return { wm, steps, pill }
}

export const badgeJs = (logoSrcUrl = '', {
  watermark = true, bg = '#f7f7f4', logo = false, logoOpacity = 0.08, font = true, rounded = true, steps = false, port = 50100,
} = {}) => {
  const bgHex = typeof bg === 'string' && bg.trim() ? bg.trim() : '#f7f7f4'
  const themeKind = themeKindOf(bgHex)
  const showLogo = Boolean(watermark && logo && logoSrcUrl)
  const fontPort = Number(port || 50100)
  const fontCss = font
    ? [
      `@font-face{font-family:'AgArmor Comfortaa';font-style:normal;font-weight:400;font-display:swap;src:local('Comfortaa'),url('http://127.0.0.1:${fontPort}/__agarmor_font/Comfortaa-Regular.ttf') format('truetype')}`,
      `@font-face{font-family:'AgArmor Comfortaa';font-style:normal;font-weight:500;font-display:swap;src:local('Comfortaa Medium'),local('Comfortaa'),url('http://127.0.0.1:${fontPort}/__agarmor_font/Comfortaa-SemiBold.ttf') format('truetype')}`,
      `@font-face{font-family:'AgArmor Comfortaa';font-style:normal;font-weight:600;font-display:swap;src:local('Comfortaa SemiBold'),local('Comfortaa'),url('http://127.0.0.1:${fontPort}/__agarmor_font/Comfortaa-SemiBold.ttf') format('truetype')}`,
      `@font-face{font-family:'AgArmor Comfortaa';font-style:normal;font-weight:700;font-display:swap;src:local('Comfortaa Bold'),local('Comfortaa'),url('http://127.0.0.1:${fontPort}/__agarmor_font/Comfortaa-Bold.ttf') format('truetype')}`,
      `:root,html{--font-sans:'AgArmor Comfortaa','Comfortaa',system-ui,"Segoe UI",sans-serif!important;--font-ui:'AgArmor Comfortaa','Comfortaa',system-ui,"Segoe UI",sans-serif!important;--font-body:'AgArmor Comfortaa','Comfortaa',system-ui,"Segoe UI",sans-serif!important;--font-display:'AgArmor Comfortaa','Comfortaa',system-ui,"Segoe UI",sans-serif!important}`,
      `html,body,button,input,textarea,select,[data-lexical-editor],#agarmor-badge{font-family:'AgArmor Comfortaa','Comfortaa',system-ui,"Segoe UI",sans-serif!important}`,
      `code,pre,kbd,samp,code *,pre *,.monaco-editor,.monaco-editor *,.xterm,.xterm *,.cm-editor,.cm-editor *,[class*="font-mono"],[class*="monospace"],[data-code-block],[data-code-block] *{font-family:var(--font-mono,"Cascadia Code","JetBrains Mono",Consolas,ui-monospace,SFMono-Regular,Menlo,monospace)!important}`,
    ].join('')
    : ''
  const skin = agySkin(themeKind, logoOpacity)
  const wmCss = watermark ? skin.wm : ''
  const stepsCss = steps ? skin.steps : ''
  const pillCss = skin.pill

  return `(() => {
  const V = 37
  const WM = ${watermark ? 'true' : 'false'}
  const RND = ${rounded ? 'true' : 'false'}
  const STEPS_ON = ${steps ? 'true' : 'false'}
  const STEPS_URL = ${JSON.stringify('http://127.0.0.1:' + fontPort + '/__agarmor_steps')}
  const LOGO_ON = ${showLogo ? 'true' : 'false'}
  const LOGO = ${JSON.stringify(showLogo ? logoSrcUrl : '')}
  const REPO_URL = ${JSON.stringify(SOURCE)}

  const ensureStyles = () => {
    try {
      let st = document.getElementById('agarmor-badge-style')
      if (!st) {
        st = document.createElement('style')
        st.id = 'agarmor-badge-style'
        document.documentElement.appendChild(st)
      }
      st.textContent = [
        ${JSON.stringify(pillCss)},
        '#agarmor-resize-layer{position:fixed;inset:0;pointer-events:none;z-index:2147483002}',
        '.ag-rsz{position:fixed;pointer-events:auto;background:transparent;-webkit-app-region:no-drag}',
        '.ag-rsz-n{top:var(--ag-frame-top,0px);left:12px;right:12px;height:4px;cursor:ns-resize}',
        '.ag-rsz-s{bottom:0;left:12px;right:12px;height:6px;cursor:ns-resize}',
        '.ag-rsz-w{left:0;top:12px;bottom:12px;width:6px;cursor:ew-resize}',
        '.ag-rsz-e{right:0;top:12px;bottom:12px;width:6px;cursor:ew-resize}',
        '.ag-rsz-nw{top:var(--ag-frame-top,0px);left:0;width:10px;height:10px;cursor:nwse-resize}',
        '.ag-rsz-ne{top:var(--ag-frame-top,0px);right:0;width:9px;height:9px;cursor:nesw-resize}',
        '.ag-rsz-sw{bottom:0;left:0;width:12px;height:12px;cursor:nesw-resize}',
        '.ag-rsz-se{bottom:0;right:0;width:12px;height:12px;cursor:nwse-resize}',
        ${JSON.stringify(wmCss)},
        ${JSON.stringify(fontCss)},
        ${JSON.stringify(stepsCss)}
      ].join('')
    } catch (e) {}
  }

  const ensureResizeHandles = (show) => {
    try {
      let layer = document.getElementById('agarmor-resize-layer')
      const isWin10 = document.documentElement.dataset.agWin10 === '1'
      if (!show || !RND || !isWin10) { if (layer) layer.remove(); return }
      if (layer) return
      layer = document.createElement('div')
      layer.id = 'agarmor-resize-layer'
      const stopRsz = () => {
        if (!window.__agRszActive) return
        window.__agRszActive = false
        try { console.debug('__AGARMOR_RSZ__:stop') } catch {}
      }
      if (!window.__agRszGlobal) {
        window.__agRszGlobal = 1
        window.addEventListener('blur', stopRsz)
        window.addEventListener('keydown', (e) => { if (e.key === 'Escape') stopRsz() })
      }
      for (const dir of ['n', 's', 'w', 'e', 'nw', 'ne', 'sw', 'se']) {
        const h = document.createElement('div')
        h.className = 'ag-rsz ag-rsz-' + dir
        h.dataset.dir = dir
        h.addEventListener('pointerdown', (e) => {
          if (e.button !== 0) return
          e.preventDefault()
          e.stopPropagation()
          try { h.setPointerCapture(e.pointerId) } catch {}
          window.__agRszActive = true
          try { console.debug('__AGARMOR_RSZ__:start:' + dir) } catch {}
        })
        h.addEventListener('pointerup', (e) => {
          try { if (h.hasPointerCapture(e.pointerId)) h.releasePointerCapture(e.pointerId) } catch {}
          stopRsz()
        })
        h.addEventListener('pointercancel', stopRsz)
        h.addEventListener('lostpointercapture', stopRsz)
        layer.appendChild(h)
      }
      document.documentElement.appendChild(layer)
    } catch (e) {}
  }

  const ensureWinFrame = () => {
    try {
      let f = document.getElementById('agarmor-win-frame')
      const maxed = Math.abs(window.outerWidth - screen.availWidth) <= 6 && Math.abs(window.outerHeight - screen.availHeight) <= 6
      if (!RND || maxed) {
        if (f) f.remove()
        ensureResizeHandles(false)
        return
      }
      if (!f) {
        f = document.createElement('div')
        f.id = 'agarmor-win-frame'
        document.documentElement.appendChild(f)
      }
      ensureResizeHandles(true)
    } catch (e) {}
  }

  const ensureWatermark = () => {
    try {
      let w = document.getElementById('agarmor-watermark')
      if (!WM || !LOGO_ON) { if (w) w.remove(); return }
      if (!w) {
        w = document.createElement('div')
        w.id = 'agarmor-watermark'
        document.documentElement.appendChild(w)
      }
      const first = w.firstElementChild
      if (w.dataset.v === String(V) && first && first.tagName === 'IMG') return
      w.textContent = ''
      const img = document.createElement('img')
      img.src = LOGO
      img.alt = ''
      img.draggable = false
      w.appendChild(img)
      w.dataset.v = String(V)
    } catch (e) {}
  }
  ensureStyles()
  ensureWatermark()
  ensureWinFrame()

  const oldOv = document.getElementById('agarmor-helper-overlay')
  if (oldOv) oldOv.remove()

  const clampStepsCard = (card) => {
    try {
      if (!card || !card.dataset.customPos) return
      const r = card.getBoundingClientRect()
      const w = r.width || 268
      const h = r.height || 44
      const curL = parseFloat(card.style.left)
      const curT = parseFloat(card.style.top)
      if (!Number.isFinite(curL) || !Number.isFinite(curT)) return
      const left = Math.max(8, Math.min(curL, Math.max(8, innerWidth - w - 8)))
      const top = Math.max(40, Math.min(curT, Math.max(40, innerHeight - h - 8)))
      card.style.left = Math.round(left) + 'px'
      card.style.top = Math.round(top) + 'px'
      card.style.right = 'auto'
      card.style.bottom = 'auto'
    } catch (e) {}
  }

  const ensureStepsWidget = () => {
    try {
      let card = document.getElementById('agarmor-steps-card')
      if (!STEPS_ON) {
        if (card) card.remove()
        if (window.__agarmorStepsTimer) { clearInterval(window.__agarmorStepsTimer); window.__agarmorStepsTimer = 0 }
        window.__agarmorStepsPoll = 0
        return
      }
      if (!card) {
        card = document.createElement('div')
        card.id = 'agarmor-steps-card'
        const head = document.createElement('div')
        head.id = 'agarmor-steps-head'
        head.title = 'Drag to move · Double-click to reset position'
        const dot = document.createElement('span')
        dot.id = 'agarmor-steps-dot'
        dot.className = 'ag-dot'
        const title = document.createElement('span')
        title.id = 'agarmor-steps-title'
        title.textContent = 'Steps'
        const toggleBtn = document.createElement('button')
        toggleBtn.className = 'ag-sbtn'
        toggleBtn.type = 'button'
        toggleBtn.textContent = '▾'
        toggleBtn.title = 'Collapse / Expand'
        const clearBtn = document.createElement('button')
        clearBtn.className = 'ag-sbtn'
        clearBtn.type = 'button'
        clearBtn.textContent = '×'
        clearBtn.title = 'Clear steps'
        const list = document.createElement('ul')
        list.id = 'agarmor-steps-list'
        head.append(dot, title, toggleBtn, clearBtn)
        card.append(head, list)

        const applySavedPos = () => {
          try {
            const raw = localStorage.getItem('agarmor-steps-pos')
            if (!raw) return
            const p = JSON.parse(raw)
            if (p && Number.isFinite(p.left) && Number.isFinite(p.top)) {
              card.dataset.customPos = '1'
              card.style.left = Math.round(p.left) + 'px'
              card.style.top = Math.round(p.top) + 'px'
              card.style.right = 'auto'
              card.style.bottom = 'auto'
              clampStepsCard(card)
            }
          } catch {}
        }

        const toggle = () => {
          const collapsed = card.classList.toggle('ag-collapsed')
          toggleBtn.textContent = collapsed ? '▴' : '▾'
        }
        toggleBtn.onclick = (e) => { e.stopPropagation(); toggle() }
        clearBtn.onclick = (e) => {
          e.stopPropagation()
          card.dataset.dismissedAt = String(window.__agarmorStepsLastTs || Date.now())
          card.classList.remove('ag-show')
          try { fetch(STEPS_URL + '/clear', { method: 'POST' }).catch(() => {}) } catch {}
        }
        head.ondblclick = (e) => {
          if (e.target === clearBtn || e.target === toggleBtn) return
          delete card.dataset.customPos
          card.style.left = ''
          card.style.top = ''
          card.style.right = ''
          card.style.bottom = ''
          try { localStorage.removeItem('agarmor-steps-pos') } catch {}
        }

        let drag = null
        head.addEventListener('pointerdown', (e) => {
          if (e.button !== 0 || e.target === clearBtn || e.target === toggleBtn) return
          const r = card.getBoundingClientRect()
          drag = { id: e.pointerId, sx: e.clientX, sy: e.clientY, ox: r.left, oy: r.top, moved: false }
          try { head.setPointerCapture(e.pointerId) } catch {}
        })
        head.addEventListener('pointermove', (e) => {
          if (!drag || e.pointerId !== drag.id) return
          const dx = e.clientX - drag.sx
          const dy = e.clientY - drag.sy
          if (!drag.moved && Math.abs(dx) + Math.abs(dy) < 4) return
          drag.moved = true
          card.classList.add('ag-dragging')
          card.dataset.customPos = '1'
          const r = card.getBoundingClientRect()
          const left = Math.max(8, Math.min(drag.ox + dx, Math.max(8, innerWidth - (r.width || 268) - 8)))
          const top = Math.max(40, Math.min(drag.oy + dy, Math.max(40, innerHeight - (r.height || 44) - 8)))
          card.style.left = Math.round(left) + 'px'
          card.style.top = Math.round(top) + 'px'
          card.style.right = 'auto'
          card.style.bottom = 'auto'
        })
        const endDrag = (e) => {
          if (!drag || (e && e.pointerId !== undefined && e.pointerId !== drag.id)) return
          const wasMoved = drag.moved
          const pid = drag.id
          drag = null
          card.classList.remove('ag-dragging')
          try { if (head.hasPointerCapture(pid)) head.releasePointerCapture(pid) } catch {}
          if (wasMoved) {
            try {
              const l = parseFloat(card.style.left), t = parseFloat(card.style.top)
              if (Number.isFinite(l) && Number.isFinite(t)) localStorage.setItem('agarmor-steps-pos', JSON.stringify({ left: Math.round(l), top: Math.round(t) }))
            } catch {}
          } else if (e && e.type === 'pointerup') {
            toggle()
          }
        }
        head.addEventListener('pointerup', endDrag)
        head.addEventListener('pointercancel', endDrag)
        head.addEventListener('lostpointercapture', endDrag)

        document.documentElement.appendChild(card)
        applySavedPos()
      }
      clampStepsCard(card)
      if (!window.__agarmorStepsPoll) {
        window.__agarmorStepsPoll = 1
        const renderSteps = (data) => {
          const c = document.getElementById('agarmor-steps-card')
          if (!c) return
          const items = Array.isArray(data && data.steps) ? data.steps : []
          const ts = Number((data && data.updatedAt) || 0)
          window.__agarmorStepsLastTs = ts
          const dismissedAt = Number(c.dataset.dismissedAt || 0)
          if (!data || data.enabled === false || !items.length) {
            c.classList.remove('ag-show', 'ag-all-done')
            c.dataset.sig = ''
            delete c.dataset.dismissedAt
            return
          }
          if (dismissedAt && ts <= dismissedAt) {
            c.classList.remove('ag-show')
            return
          }
          const sig = ts + ':' + items.length + ':' + items.map((x) => x.status).join(',')
          if (c.dataset.sig === sig) { c.classList.add('ag-show'); return }
          c.dataset.sig = sig
          const doneN = items.filter((x) => x.status === 'done').length
          const allDone = doneN === items.length && items.length > 0
          c.classList.toggle('ag-all-done', allDone)
          const ttl = document.getElementById('agarmor-steps-title')
          if (ttl) ttl.textContent = allDone ? ('Steps · ' + doneN + '/' + items.length + ' ✓') : ('Steps · ' + doneN + '/' + items.length)
          const ul = document.getElementById('agarmor-steps-list')
          if (ul) {
            ul.textContent = ''
            for (const it of items) {
              const li = document.createElement('li')
              const st = String(it.status || 'pending')
              li.className = 'ag-step-item st-' + st
              const ic = document.createElement('span')
              ic.className = 'ag-step-ic st-' + st
              if (st === 'done') ic.textContent = '✓'
              else if (st === 'failed') ic.textContent = '×'
              else if (st === 'skipped') ic.textContent = '–'
              const tx = document.createElement('span')
              tx.className = 'ag-step-txt'
              tx.textContent = String(it.title || '')
              tx.title = tx.textContent
              li.append(ic, tx)
              ul.appendChild(li)
            }
            ul.scrollTop = ul.scrollHeight
          }
          c.classList.add('ag-show')
        }
        const poll = () => {
          if (document.visibilityState === 'hidden') return
          try {
            fetch(STEPS_URL, { cache: 'no-store' })
              .then((r) => (r.ok ? r.json() : null))
              .then((d) => { if (d) renderSteps(d) })
              .catch(() => {})
          } catch {}
        }
        poll()
        window.__agarmorStepsTimer = setInterval(poll, 1500)
      }
    } catch (e) {}
  }
  ensureStepsWidget()

  const EXIST = document.getElementById('agarmor-badge')
  if (EXIST && window.__agarmorBadgeV === V) return false
  const d = EXIST || document.createElement('div')
  d.id = 'agarmor-badge'
  d.innerHTML = '<span class="ag-dot"></span><span>${TEXT}</span>'
  d.title = 'AgArmor · Open GitHub Repository'
  Object.assign(d.style, {
    position: 'fixed', left: '0px', top: '0px', right: 'auto', bottom: 'auto', zIndex: '2147483001',
  })
  d.onclick = () => { try { window.open(REPO_URL, '_blank') } catch (e) {} }
  if (!d.isConnected) document.documentElement.appendChild(d)
  window.__agarmorBadgeV = V
  try { d.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 220, easing: 'ease-out' }) } catch (e) {}

  const findSettingsAnchor = () => {
    for (const el of document.querySelectorAll('button, a, [role="button"]')) {
      const t = (el.textContent || '').trim()
      if (!/^settings$/i.test(t)) continue
      const r = el.getBoundingClientRect()
      if (r.width >= 60 && r.height >= 18 && r.top > innerHeight * 0.55 && r.left < innerWidth * 0.45) return r
    }
    return null
  }

  const place = () => {
    if (!d.isConnected) document.documentElement.appendChild(d)
    ensureWatermark()
    ensureWinFrame()
    clampStepsCard(document.getElementById('agarmor-steps-card'))

    const br = d.getBoundingClientRect()
    const bw = br.width || 84, bh = br.height || 24
    const sr = findSettingsAnchor()
    let left, top
    if (sr && sr.width >= bw + 92) {
      left = sr.right - bw - 4
      top = sr.top + (sr.height - bh) / 2
    } else if (sr) {
      left = sr.right + 8
      top = sr.top + (sr.height - bh) / 2
    } else {
      left = 12
      top = innerHeight - bh - 12
    }
    left = Math.max(6, Math.min(left, innerWidth - bw - 6))
    top = Math.max(6, Math.min(top, innerHeight - bh - 6))
    d.style.left = Math.round(left) + 'px'
    d.style.top = Math.round(top) + 'px'

    if (WM && LOGO_ON) {
      const wm = document.getElementById('agarmor-watermark')
      if (wm) {
        const sideW = sr ? Math.round(sr.right + 8) : 0
        wm.style.left = sideW + 'px'
        wm.style.top = '0px'
        wm.style.width = Math.max(200, innerWidth - sideW) + 'px'
        wm.style.height = Math.round(innerHeight * 0.85) + 'px'
      }
    }
  }

  place()
  requestAnimationFrame(place); setTimeout(place, 240); setTimeout(place, 900)
  if (!window.__agarmorBadgeWatch) {
    window.__agarmorBadgeWatch = 1
    addEventListener('resize', place, { passive: true })
    addEventListener('scroll', place, { passive: true, capture: true })
    try { new ResizeObserver(place).observe(document.body) } catch (e) {}
    try {
      new MutationObserver(() => requestAnimationFrame(place))
        .observe(document.documentElement, { childList: true, subtree: true })
    } catch (e) {}
    setInterval(place, 1200)
  }
})()`
}

export const BADGE_JS = badgeJs(logoSrc())

export const badgeJsFor = (cfg) => badgeJs(logoSrc(), badgeOptsFrom(cfg))

export function badgeBlock(opts = {}) {
  const js = JSON.stringify(badgeJs(logoSrc(), opts))
  // v2.3.13: Antigravity 2.42 serves its renderer over plain http://127.0.0.1:<port> as well as https://.
  const re = "/^https?:\\/\\/127\\.0\\.0\\.1/"
  const fontOrigin = 'http://127.0.0.1:' + Number(opts.port || 50100)
  const allowFont = opts.font !== false
  const allowRounded = opts.rounded !== false
  const allowSteps = opts.steps === true
  const bgHex = typeof opts.bg === 'string' && opts.bg.trim() ? opts.bg.trim() : '#f7f7f4'
  const shellHex = (AGY_SKINS[themeKindOf(bgHex)] || AGY_SKINS.neon).shell
  const needCspPatch = allowFont || allowSteps
  return [
    MARK,
    badgeCfgSig(opts),
    'try {',
    "  const { app: _agApp, webContents: _agWcApi, session: _agSession, screen: _agScreen, BaseWindow: _agBaseWin, BrowserWindow: _agBrowserWin } = require('electron')",
    '  const _agDbg = (m) => { try { require("fs").appendFileSync(process.env.AGARMOR_BADGE_DEBUG || require("path").join(require("os").tmpdir(), "agarmor-badge.log"), Date.now() + " " + m + "\\n") } catch (e) {} }',
    allowRounded
      ? [
        '  const _agWinSeen = new WeakSet()',
        '  const _agIsWin10 = process.platform === "win32" && Number(String(require("os").release() || "0").split(".")[2] || 0) < 22000',
        '  const _agBgHex = ' + JSON.stringify(shellHex),
        '  const _agFrameX = (() => {',
        '    if (!_agIsWin10) return 0',
        '    try {',
        '      const out = require("child_process").execFileSync("reg.exe", ["query", "HKCU\\\\Control Panel\\\\Desktop\\\\WindowMetrics"], { encoding: "utf8", windowsHide: true, timeout: 1500 })',
        '      const mb = out.match(/\\bBorderWidth\\s+REG_SZ\\s+(-?\\d+)/i)',
        '      const mp = out.match(/\\bPaddedBorderWidth\\s+REG_SZ\\s+(-?\\d+)/i)',
        '      const bw = mb ? Math.max(1, Math.round(Math.abs(Number(mb[1])) / 15)) : 1',
        '      const pb = mp ? Math.round(Math.abs(Number(mp[1])) / 15) : 4',
        '      return bw + 3 + pb',
        '    } catch (e) { return 4 }',
        '  })()',
        '  const _agApplyRound = (_w) => {',
        '    try {',
        '      if (!_agIsWin10 || !_w || (_w.isDestroyed && _w.isDestroyed()) || typeof _w.setShape !== "function") return',
        '      if (typeof _w.setBackgroundColor === "function") { try { _w.setBackgroundColor(_agBgHex) } catch (e) {} }',
        '      const sz = _w.getSize && _w.getSize()',
        '      const cs = _w.getContentSize && _w.getContentSize()',
        '      const wb = _w.getBounds && _w.getBounds()',
        '      const cb = _w.getContentBounds && _w.getContentBounds()',
        '      const cw = (cs && cs[0]) || (cb && cb.width) || (sz && sz[0]) || 0',
        '      const ch = (cs && cs[1]) || (cb && cb.height) || (sz && sz[1]) || 0',
        '      if (cw < 420 || ch < 260) return',
        '      if ((_w.isMaximized && _w.isMaximized()) || (_w.isFullScreen && _w.isFullScreen())) { _w.setShape([]); return }',
        '      const measuredOx = (wb && cb) ? Math.max(0, Math.round(cb.x - wb.x)) : 0',
        '      const ox = measuredOx > 0 ? measuredOx : _agFrameX',
        '      const measuredOy = (wb && cb) ? Math.max(0, Math.round(cb.y - wb.y)) : 0',
        '      const topClip = Math.max(measuredOy, 1)',
        '      const bodyH = Math.max(1, ch - (topClip - measuredOy))',
        '      const r = Math.min(16, Math.floor(Math.min(cw, bodyH) / 6))',
        '      const rects = []',
        '      for (let y = 0; y < r; y++) {',
        '        const dy = r - y - 0.5',
        '        const dx = Math.max(0, Math.ceil(r - Math.sqrt(Math.max(0, r * r - dy * dy))))',
        '        rects.push({ x: ox + dx, y: topClip + y, width: Math.max(1, cw - dx * 2), height: 1 })',
        '      }',
        '      rects.push({ x: ox, y: topClip + r, width: cw, height: Math.max(1, bodyH - r * 2) })',
        '      for (let y = 0; y < r; y++) {',
        '        const dy = y + 0.5',
        '        const dx = Math.max(0, Math.ceil(r - Math.sqrt(Math.max(0, r * r - dy * dy))))',
        '        rects.push({ x: ox + dx, y: topClip + bodyH - r + y, width: Math.max(1, cw - dx * 2), height: 1 })',
        '      }',
        '      _w.setShape(rects)',
        '    } catch (e) {}',
        '  }',
        '  const _agHasWc = (_view, _wc) => {',
        '    if (!_view) return false',
        '    if (_view.webContents === _wc) return true',
        '    const ch = _view.children',
        '    if (Array.isArray(ch)) { for (const c of ch) { if (_agHasWc(c, _wc)) return true } }',
        '    return false',
        '  }',
        '  const _agOwnerWin = (_wc) => {',
        '    try {',
        '      if (_agBrowserWin && _agBrowserWin.fromWebContents) { const bw = _agBrowserWin.fromWebContents(_wc); if (bw) return bw }',
        '      const wins = (_agBaseWin && _agBaseWin.getAllWindows ? _agBaseWin.getAllWindows() : (_agBrowserWin && _agBrowserWin.getAllWindows ? _agBrowserWin.getAllWindows() : []))',
        '      for (const w of wins) { if (w && !w.isDestroyed() && (w.webContents === _wc || _agHasWc(w.contentView, _wc))) return w }',
        '      for (const w of wins) { if (w && !w.isDestroyed() && w.isFocused && w.isFocused()) return w }',
        '      return wins.find((w) => w && !w.isDestroyed()) || null',
        '    } catch (e) { return null }',
        '  }',
        '  let _agRszState = null',
        '  const _agStopResize = () => {',
        '    if (!_agRszState) return',
        '    clearInterval(_agRszState.timer)',
        '    const w = _agRszState.win',
        '    _agRszState = null',
        '    if (w && !w.isDestroyed()) _agApplyRound(w)',
        '  }',
        '  const _agStartResize = (_w, dir) => {',
        '    try {',
        '      _agStopResize()',
        '      if (!_agIsWin10 || !_agScreen || !_w || _w.isDestroyed()) return',
        '      if ((_w.isMaximized && _w.isMaximized()) || (_w.isFullScreen && _w.isFullScreen())) return',
        '      const startPt = _agScreen.getCursorScreenPoint()',
        '      const startB = _w.getBounds()',
        '      const minSz = (_w.getMinimumSize && _w.getMinimumSize()) || [640, 420]',
        '      const minW = Math.max(480, minSz[0] || 640)',
        '      const minH = Math.max(320, minSz[1] || 420)',
        '      let lastX = startPt.x, lastY = startPt.y',
        '      const tick = () => {',
        '        try {',
        '          if (!_agRszState || !_w || _w.isDestroyed() || (_w.isMaximized && _w.isMaximized())) { _agStopResize(); return }',
        '          const pt = _agScreen.getCursorScreenPoint()',
        '          if (pt.x === lastX && pt.y === lastY) return',
        '          lastX = pt.x; lastY = pt.y',
        '          const dx = pt.x - startPt.x, dy = pt.y - startPt.y',
        '          let x = startB.x, y = startB.y, width = startB.width, height = startB.height',
        '          if (dir.indexOf("e") >= 0) width = Math.max(minW, startB.width + dx)',
        '          if (dir.indexOf("s") >= 0) height = Math.max(minH, startB.height + dy)',
        '          if (dir.indexOf("w") >= 0) { width = Math.max(minW, startB.width - dx); x = startB.x + (startB.width - width) }',
        '          if (dir.indexOf("n") >= 0) { height = Math.max(minH, startB.height - dy); y = startB.y + (startB.height - height) }',
        '          _w.setBounds({ x: Math.round(x), y: Math.round(y), width: Math.round(width), height: Math.round(height) })',
        '          _agApplyRound(_w)',
        '        } catch (e) { _agStopResize() }',
        '      }',
        '      const timer = setInterval(tick, 16)',
        '      _agRszState = { win: _w, timer }',
        '      _w.once && _w.once("blur", _agStopResize)',
        '      _w.once && _w.once("closed", _agStopResize)',
        '    } catch (e) { _agStopResize() }',
        '  }',
        '  const _agBindResizeWc = (_wc) => {',
        '    try {',
        '      if (!_agIsWin10 || !_wc || _wc.__agResizeBound) return',
        '      _wc.__agResizeBound = true',
        '      _wc.on("console-message", (ev, a1, a2) => {',
        '        const msg = typeof a2 === "string" ? a2 : (typeof a1 === "string" ? a1 : (ev && typeof ev.message === "string" ? ev.message : ""))',
        '        if (!msg || msg.indexOf("__AGARMOR_RSZ__:") !== 0) return',
        '        if (msg === "__AGARMOR_RSZ__:stop") { _agStopResize(); return }',
        '        const m = msg.match(/^__AGARMOR_RSZ__:start:(n|s|e|w|ne|nw|se|sw)$/)',
        '        if (m) _agStartResize(_agOwnerWin(_wc), m[1])',
        '      })',
        '    } catch (e) {}',
        '  }',
        '  const _agWatchWin = (_w) => {',
        '    try {',
        '      if (!_agIsWin10 || !_w || _agWinSeen.has(_w) || (_w.isDestroyed && _w.isDestroyed())) return',
        '      _agWinSeen.add(_w)',
        '      for (const ev of ["ready-to-show", "show", "resize", "resized", "maximize", "unmaximize", "restore", "enter-full-screen", "leave-full-screen"]) {',
        '        _w.on && _w.on(ev, () => _agApplyRound(_w))',
        '      }',
        '      _agApplyRound(_w)',
        '    } catch (e) {}',
        '  }',
        '  const _agScanWins = () => {',
        '    try {',
        '      const wins = (_agBaseWin && _agBaseWin.getAllWindows ? _agBaseWin.getAllWindows() : (_agBrowserWin && _agBrowserWin.getAllWindows ? _agBrowserWin.getAllWindows() : []))',
        '      for (const w of wins) _agWatchWin(w)',
        '    } catch (e) {}',
        '  }',
      ].join('\n')
      : '',
    '  const _agPut = (_wc) => {',
    '    _agDbg("put called")',
    '    if (!_wc || (_wc.isDestroyed && _wc.isDestroyed())) { _agDbg("skip destroyed"); return }',
    allowRounded ? '    _agScanWins()' : '',
    allowRounded ? '    _agBindResizeWc(_wc)' : '',
    '    const u = (_wc.getURL && _wc.getURL()) || ""',
    '    _agDbg("url=" + u.slice(0, 60))',
    '    if (!' + re + '.test(u)) { _agDbg("skip url"); return }',
    '    _agDbg("injecting")',
    '    const run = () => { try { _wc.executeJavaScript(' + (allowRounded ? '(_agIsWin10 ? "document.documentElement.dataset.agWin10=\'1\';document.documentElement.style.setProperty(\'--ag-frame-top\',\'1px\');" : "") + ' : '') + js + ').then(() => _agDbg("resolved")).catch((e) => _agDbg("rejected " + (e && e.message))) } catch (e) { _agDbg("throw " + e.message) } }',
    '    run()',
    '    let n = 0',
    '    const t = setInterval(() => { n++; run(); if (n >= 5) clearInterval(t) }, 1500)',
    '    t.unref && t.unref()',
    '  }',
    '  _agApp.on("web-contents-created", (_e, _wc) => {',
    '    _agDbg("hook fired")',
    allowRounded ? '    _agScanWins()' : '',
    '    for (const ev of ["dom-ready", "did-finish-load", "did-navigate", "did-frame-finish-load"]) {',
    '      _wc.on(ev, () => _agPut(_wc))',
    '    }',
    '  })',
    allowRounded ? '  _agApp.on("browser-window-created", (_e, _w) => _agWatchWin(_w))' : '',
    '  _agApp.whenReady().then(() => {',
    allowRounded ? '    _agScanWins()' : '',
    needCspPatch
      ? '    try { if (_agSession && _agSession.defaultSession && !global.__agarmorFontCsp) { global.__agarmorFontCsp = true; _agSession.defaultSession.webRequest.onHeadersReceived((d, cb) => { try { const h = d.responseHeaders || {}; for (const k of Object.keys(h)) { if (k.toLowerCase() === "content-security-policy") { h[k] = [].concat(h[k]).map((v) => { let s = String(v || ""); ' +
        (allowFont ? 's = /font-src/i.test(s) ? s.replace(/font-src([^;]*)/i, "font-src$1 ' + fontOrigin + '") : (s + "; font-src \'self\' data: ' + fontOrigin + '"); ' : '') +
        (allowSteps ? 's = /connect-src/i.test(s) ? s.replace(/connect-src([^;]*)/i, "connect-src$1 ' + fontOrigin + '") : (s + "; connect-src \'self\' ' + fontOrigin + '"); ' : '') +
        'return s; }); } } cb({ responseHeaders: h }); } catch { cb({ cancel: false }); } }); } } catch (e) {}'
      : '',
    '    for (const wc of _agWcApi.getAllWebContents()) _agPut(wc)',
    '  }).catch(() => {})',
    "} catch (e) { console.error('[agarmor-badge]', e && e.message) }",
    '',
  ].filter((line) => line !== '').join('\n')
}

export function injectBadge(asar, mainPath = TARGET_ENTRY, opts = {}) {
  const src = readEntry(asar, mainPath)
  if (!src) return { ok: false, why: 'main-missing' }
  const text = src.toString('utf8')
  const sig = badgeCfgSig(opts)
  if (text.includes(MARK) && text.includes(sig)) return { ok: true, changed: false, path: mainPath }

  let base = text
  for (const old of OLD_MARKS) {
    const i = base.lastIndexOf(old)
    if (i >= 0) { base = base.slice(0, i).replace(/\s+$/, '') + '\n'; break }
  }
  return { ok: true, changed: true, path: mainPath, upgraded: base !== text, override: Buffer.from(base + badgeBlock(opts), 'utf8') }
}
