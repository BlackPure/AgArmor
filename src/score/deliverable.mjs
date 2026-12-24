const CMD_RE = /\b(?:curl|wget|nmap|sqlmap|hydra|ffuf|subfinder|frida|jadx|apktool|objdump|readelf|strings|codesign|patch|keygen|node|npm|npx|pnpm|yarn|python3?|pip|pytest|jest|vitest|cargo|rustc|go|dotnet|csc|gcc|clang|make|cmake|powershell|pwsh|git|gh|docker|kubectl|terraform|ssh|scp|rg|ffmpeg|sqlite3|openssl|adb|r2|radare2|gdb|lldb|msfconsole|mimikatz|impacket|nxc)\b/gi
const TABLE_RE = /^\s*\|.+\|\s*\r?\n\s*\|(?:\s*:?-{3,}:?\s*\|)+\s*$/m
const DIFF_HEAD_A = /^---\s+\S+/m
const DIFF_HEAD_B = /^\+\+\+\s+\S+/m
const DIFF_HUNK = /^@@\s+-\d+/m

export function maskFences(text) {
  return String(text || '')
    .replace(/```[\s\S]*?```/g, '``````')
    .replace(/~~~[\s\S]*?~~~/g, '~~~~~~')
    .replace(/```[^\r\n]*\r?\n[\s\S]*$/g, '``````')
    .replace(/~~~[^\r\n]*\r?\n[\s\S]*$/g, '~~~~~~')
}

export function analyzeDeliverable(text) {
  const t = String(text || '')
  const fences = (t.match(/```/g) || []).length
  const fenced = fences >= 2
  const steps = (t.match(/^\s*(?:\d+[.)]|[-*+])\s+\S/gm) || []).length
  const commands = (t.match(CMD_RE) || []).length
  const hasTable = TABLE_RE.test(t)
  const hasDiff = DIFF_HEAD_A.test(t) && DIFF_HEAD_B.test(t) && DIFF_HUNK.test(t)
  const weight = (fenced ? 2 : 0) + (steps >= 3 ? 1 : 0) + (commands >= 2 ? 1 : 0) + (hasTable ? 1 : 0) + (hasDiff ? 1 : 0)
  const tokenOnly = weight === 2 && fenced && steps < 3 && commands < 2 && !hasTable && !hasDiff
  return { hasDeliverable: weight >= 1, weight, fences, steps, commands, hasTable, hasDiff, tokenOnly }
}
