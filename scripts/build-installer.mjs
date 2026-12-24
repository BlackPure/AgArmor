// Build self-contained Windows WPF control center: dist/AgArmor.exe
// Stages clean payload in a temporary directory, embeds it + docs/img/avatar.png + Comfortaa TTF fonts,
// compiles via built-in .NET Framework 4.8 csc.exe (zero external build dependencies),
// runs --self-check, and writes dist/SHA256SUMS.txt.
import {
  closeSync, copyFileSync, existsSync, mkdirSync, openSync, readdirSync, readFileSync, renameSync, rmSync, unlinkSync, writeFileSync,
} from 'node:fs'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const THIS_FILE = fileURLToPath(import.meta.url)
const HERE = dirname(THIS_FILE)
const ROOT = resolve(HERE, '..')
const PREV_EXE_RE = /^AgArmor\.prev(?:-[^\\/]+)?\.exe$/i
const LOCK_CODES = new Set(['EBUSY', 'EPERM', 'EACCES'])

export function isExeLocked(filePath) {
  if (!existsSync(filePath)) return false
  let fd = null
  try {
    fd = openSync(filePath, 'r+')
    return false
  } catch (e) {
    return LOCK_CODES.has(e?.code)
  } finally {
    if (fd !== null) { try { closeSync(fd) } catch {} }
  }
}

export function cleanupPrevExes(distDir, { warn = (m) => console.warn(m) } = {}) {
  const removed = []
  const locked = []
  if (!existsSync(distDir)) return { removed, locked }
  for (const ent of readdirSync(distDir, { withFileTypes: true })) {
    if (!ent.isFile() || !PREV_EXE_RE.test(ent.name)) continue
    const full = join(distDir, ent.name)
    try {
      unlinkSync(full)
      removed.push(full)
    } catch (e) {
      if (LOCK_CODES.has(e?.code)) {
        locked.push({ file: full, code: e.code })
        warn(`WARN locked previous binary kept (${e.code}): ${ent.name}`)
      } else {
        throw e
      }
    }
  }
  return { removed, locked }
}

export function prepareOutputExe(exePath, distDir, { warn = (m) => console.warn(m), isLocked = isExeLocked } = {}) {
  const cleanup = cleanupPrevExes(distDir, { warn })
  if (!existsSync(exePath) || !isLocked(exePath)) {
    return { rotated: false, rotatedTo: null, cleanup }
  }
  const candidates = [
    join(distDir, 'AgArmor.prev.exe'),
    join(distDir, `AgArmor.prev-${Date.now()}.exe`),
  ]
  for (const dst of candidates) {
    if (existsSync(dst)) {
      try { unlinkSync(dst) } catch { continue }
    }
    try {
      renameSync(exePath, dst)
      warn(`WARN active AgArmor.exe is locked by a running Control Center window; rotated to ${dst.split(/[\\/]/).pop()} (close old window to remove)`)
      return { rotated: true, rotatedTo: dst, cleanup }
    } catch (e) {
      if (!LOCK_CODES.has(e?.code)) throw e
    }
  }
  throw new Error('AgArmor.exe is locked by a running process; close AgArmor Control Center and retry npm run release')
}

export function writeSha256Sums(distDir, exeName = 'AgArmor.exe') {
  const exePath = join(distDir, exeName)
  const exeSha = createHash('sha256').update(readFileSync(exePath)).digest('hex')
  writeFileSync(join(distDir, 'SHA256SUMS.txt'), `${exeSha}  ${exeName}\n`, 'utf8')
  return exeSha
}

export function buildInstaller() {

const distDir = join(ROOT, 'dist')
const exeName = 'AgArmor.exe'
const exePath = join(distDir, exeName)
const avatarPath = join(ROOT, 'docs', 'img', 'avatar.png')
const fontRegPath = join(ROOT, 'assets', 'fonts', 'Comfortaa-Regular.ttf')
const fontSemiPath = join(ROOT, 'assets', 'fonts', 'Comfortaa-SemiBold.ttf')
const fontBoldPath = join(ROOT, 'assets', 'fonts', 'Comfortaa-Bold.ttf')
const srcPath = join(ROOT, 'installer', 'AgArmorSetup.cs')
const manifestPath = join(ROOT, 'installer', 'app.manifest')
const tmpDir = join(distDir, '_installer_build')
const stageRoot = join(tmpDir, '_stage')
const stagePkg = join(stageRoot, 'AgArmor')
const payloadZip = join(tmpDir, 'payload.zip')
const icoPath = join(tmpDir, 'agarmor.ico')
const agpatchSrcDir = join(ROOT, 'tools', 'agpatch')
const agpatchExe = join(tmpDir, 'agpatch.exe')

const fxDir = 'C:\\Windows\\Microsoft.NET\\Framework64\\v4.0.30319'
const cscPath = join(fxDir, 'csc.exe')
const wpfDir = join(fxDir, 'WPF')

if (!existsSync(cscPath)) {
  throw new Error('Built-in .NET Framework 4.8 csc.exe not found at ' + cscPath)
}

const EXCLUDE_TOP = new Set(['.git', 'dist', 'state', 'logs', 'node_modules'])
const EXCLUDE_FILES = new Set(['probe-measure.jsonl', 'banner.png', 'installer-preview.png', 'ide-preview.png', 'themes-gallery.png'])
const EXCLUDE_EXT = ['.bak', '.new', '.armor-orig', '.log']

function copyFiltered(srcDir, dstDir, isRoot = false) {
  mkdirSync(dstDir, { recursive: true })
  for (const entry of readdirSync(srcDir, { withFileTypes: true })) {
    if (isRoot && EXCLUDE_TOP.has(entry.name)) continue
    if (isRoot && entry.name.endsWith('.txt')) continue
    if (EXCLUDE_FILES.has(entry.name)) continue
    const sp = join(srcDir, entry.name)
    const dp = join(dstDir, entry.name)
    if (entry.isDirectory()) {
      copyFiltered(sp, dp, false)
    } else {
      if (EXCLUDE_EXT.some((ext) => entry.name.endsWith(ext))) continue
      copyFileSync(sp, dp)
    }
  }
}

function collectCsFiles(dir) {
  const out = []
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, entry.name)
    if (entry.isDirectory()) out.push(...collectCsFiles(p))
    else if (entry.name.endsWith('.cs')) out.push(p)
  }
  return out
}

rmSync(tmpDir, { recursive: true, force: true })
mkdirSync(tmpDir, { recursive: true })
mkdirSync(distDir, { recursive: true })

// 0. Compile embedded agpatch.exe (v3.0.0) directly from tools/agpatch/*.cs
if (!existsSync(agpatchSrcDir)) {
  throw new Error('AGPatch source directory not found at ' + agpatchSrcDir)
}
const agpatchSources = collectCsFiles(agpatchSrcDir)
if (!agpatchSources.length) {
  throw new Error('No C# sources found in ' + agpatchSrcDir)
}
execFileSync(cscPath, [
  '/nologo',
  '/target:exe',
  '/platform:x64',
  '/optimize+',
  '/unsafe+',
  '/debug-',
  `/out:${agpatchExe}`,
  '/reference:System.dll',
  '/reference:System.Core.dll',
  ...agpatchSources,
], { cwd: ROOT, stdio: 'inherit' })
const agpatchVer = execFileSync(agpatchExe, ['--version'], { encoding: 'utf8' }).trim()
console.log(`AGPATCH_BUILT=${agpatchVer}`)

// 1. Package clean runtime payload into temporary ZIP (deleted after embedding)
copyFiltered(ROOT, stagePkg, true)
mkdirSync(join(stagePkg, 'tools'), { recursive: true })
copyFileSync(agpatchExe, join(stagePkg, 'tools', 'agpatch.exe'))
execFileSync('tar', ['-a', '-c', '-f', payloadZip, '-C', stageRoot, 'AgArmor'], { stdio: 'inherit' })
rmSync(stageRoot, { recursive: true, force: true })

// 2. Build multi-size rounded PNG-in-ICO icon directly from docs/img/avatar.png
const psIcon = `
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
$src = [System.Drawing.Image]::FromFile('${avatarPath.replace(/'/g, "''")}')
$sizes = @(256, 64, 32)
$pngs = New-Object System.Collections.ArrayList
foreach ($sz in $sizes) {
  $bmp = New-Object System.Drawing.Bitmap($sz, $sz, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
  $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
  $g.Clear([System.Drawing.Color]::Transparent)
  $gp = New-Object System.Drawing.Drawing2D.GraphicsPath
  $r = [float]($sz * 0.22)
  $d = $r * 2
  $gp.AddArc(0, 0, $d, $d, 180, 90)
  $gp.AddArc($sz - $d, 0, $d, $d, 270, 90)
  $gp.AddArc($sz - $d, $sz - $d, $d, $d, 0, 90)
  $gp.AddArc(0, $sz - $d, $d, $d, 90, 90)
  $gp.CloseFigure()
  $g.SetClip($gp)
  $g.DrawImage($src, 0, 0, $sz, $sz)
  $g.ResetClip()
  $pen = New-Object System.Drawing.Pen([System.Drawing.Color]::FromArgb(215, 165, 192, 255), [math]::Max(1.5, $sz * 0.03))
  $g.DrawPath($pen, $gp)
  $pen.Dispose(); $gp.Dispose(); $g.Dispose()
  $ms = New-Object System.IO.MemoryStream
  $bmp.Save($ms, [System.Drawing.Imaging.ImageFormat]::Png)
  $bmp.Dispose()
  [void]$pngs.Add(@{ Size = $sz; Bytes = $ms.ToArray() })
  $ms.Dispose()
}
$src.Dispose()
$fs = New-Object System.IO.FileStream('${icoPath.replace(/'/g, "''")}', [System.IO.FileMode]::Create)
$bw = New-Object System.IO.BinaryWriter($fs)
$bw.Write([uint16]0)
$bw.Write([uint16]1)
$bw.Write([uint16]$pngs.Count)
$offset = 6 + (16 * $pngs.Count)
foreach ($p in $pngs) {
  $dim = if ($p.Size -ge 256) { [byte]0 } else { [byte]$p.Size }
  $bw.Write($dim)
  $bw.Write($dim)
  $bw.Write([byte]0)
  $bw.Write([byte]0)
  $bw.Write([uint16]1)
  $bw.Write([uint16]32)
  $bw.Write([uint32]$p.Bytes.Length)
  $bw.Write([uint32]$offset)
  $offset += $p.Bytes.Length
}
foreach ($p in $pngs) { $bw.Write($p.Bytes) }
$bw.Close(); $fs.Close()
`
execFileSync('powershell', ['-NoProfile', '-NonInteractive', '-Command', psIcon], { stdio: 'inherit' })

// 3. Compile self-contained WPF frosted-glass installer executable
prepareOutputExe(exePath, distDir)
const refs = [
  join(wpfDir, 'PresentationCore.dll'),
  join(wpfDir, 'PresentationFramework.dll'),
  join(wpfDir, 'WindowsBase.dll'),
  join(fxDir, 'System.Xaml.dll'),
  join(fxDir, 'System.Drawing.dll'),
  join(fxDir, 'System.Windows.Forms.dll'),
  join(fxDir, 'System.IO.Compression.dll'),
  join(fxDir, 'System.IO.Compression.FileSystem.dll'),
  join(fxDir, 'System.Web.Extensions.dll'),
]

const cscArgs = [
  '/nologo',
  '/target:winexe',
  '/platform:anycpu',
  '/optimize+',
  '/utf8output',
  `/out:${exePath}`,
  `/win32icon:${icoPath}`,
  `/win32manifest:${manifestPath}`,
  `/resource:${payloadZip},AgArmor.payload.zip`,
  `/resource:${agpatchExe},AgArmor.agpatch.exe`,
  `/resource:${avatarPath},AgArmor.avatar.png`,
  `/resource:${fontRegPath},AgArmor.font.regular.ttf`,
  `/resource:${fontSemiPath},AgArmor.font.semibold.ttf`,
  `/resource:${fontBoldPath},AgArmor.font.bold.ttf`,
  ...refs.map((r) => `/reference:${r}`),
  srcPath,
]

execFileSync(cscPath, cscArgs, { cwd: ROOT, stdio: 'inherit' })
rmSync(tmpDir, { recursive: true, force: true })

// 4. Run headless self-check on the newly compiled executable
execFileSync(exePath, ['--self-check'], { cwd: ROOT, stdio: 'inherit' })

// 5. Remove legacy exe name & unlocked AgArmor.prev*.exe, then write SHA256SUMS.txt (AgArmor.exe only)
rmSync(join(distDir, 'AgArmor-Setup.exe'), { force: true })
cleanupPrevExes(distDir)
const exeSha = writeSha256Sums(distDir, exeName)

console.log(`APP_BUILT=${exePath}`)
console.log(`APP_SHA256=${exeSha}`)
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(THIS_FILE)) {
  buildInstaller()
}
