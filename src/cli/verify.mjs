import { readFileSync, existsSync } from 'node:fs'
import { loadProfile } from '../host/profile.mjs'
import { verifyBinary } from '../host/verify.mjs'
import { planEdits } from '../host/anchors.mjs'
import { EXIT } from '../util/args.mjs'
import { log } from '../util/log.mjs'

export async function run(cfg, { flags, opts }) {
  const layer = opts.layer || null
  const prof = loadProfile(cfg)
  if (!prof.ok && (!layer || layer === 'binary')) {
    log.error('Profile unavailable: ' + prof.error)
    return EXIT.FATAL
  }
  const out = { version: prof.version || null, layers: {} }

  if (!layer || layer === 'binary') {
    const planned = existsSync(cfg.binaryPath)
      ? planEdits(readFileSync(cfg.binaryPath), prof.profile)
      : { edits: [], total: 0 }
    out.layers.binary = verifyBinary(cfg, prof.profile, { planned })
  }

  if (!layer || layer === 'ide') {
    const ide = await import('../layers/ide.mjs')
    const st = ide.status(cfg, prof.ok ? prof.profile : null)
    const wantBadge = cfg.badge?.enabled !== false
    const clean = st.pending === 0 && Boolean(st.local) && st.unpacked > 0 && st.hasOrig && (!wantBadge || st.badged)
    out.layers.ide = { clean, ...st }
  }

  if (!layer || layer === 'hooks') {
    const { hookLiveness, scriptDrift, audit: auditHooks, OWN_HOOK_KEYS } = await import('../layers/hooks.mjs')
    const runRes = hookLiveness(cfg)
    const drift = scriptDrift(cfg).filter((d) => d.drift || d.missingDeploy).map((d) => d.file)
    const dead = runRes.filter((r) => !r.ok)
    const configIssues = []
    for (const row of auditHooks(cfg)) {
      if (!row.exists) configIssues.push('missing ' + row.file)
      else if (row.bom) configIssues.push('BOM ' + row.file)
      else if (row.ours.length < OWN_HOOK_KEYS.length) configIssues.push(`incomplete(${row.ours.length}/${OWN_HOOK_KEYS.length}) ${row.file}`)
    }
    out.layers.hooks = {
      clean: dead.length === 0 && drift.length === 0 && configIssues.length === 0,
      ran: runRes.filter((r) => r.ok).length,
      total: runRes.length,
      drift,
      dead,
      configIssues,
    }
  }

  if (!layer || layer === 'cli') {
    const cli = await import('../layers/cli.mjs')
    out.layers.cli = cli.verify(cfg, prof.ok ? prof.profile : null)
  }

  const okAll = Object.values(out.layers).every((l) => l.clean)
  if (flags.json) { console.log(JSON.stringify(out, null, 2)); return okAll ? EXIT.OK : EXIT.ACTION }

  const whyLabel = {
    timeout: 'timed out (2.39+ fails open silently)',
    silent: 'empty stdout (legacy hosts deny)',
    'bad-json': 'invalid JSON output (dropped by protojson)',
    'not-deployed': 'not deployed',
  }

  for (const [name, r] of Object.entries(out.layers)) {
    if (name === 'hooks') {
      console.log(`hooks: ${r.clean ? 'clean' : 'DIRTY'}  live=${r.ran}/${r.total}  drift=${r.drift.length}${r.configIssues?.length ? '  config=' + r.configIssues.length : ''}`)
      for (const d of r.dead) console.log('   - hook ' + (whyLabel[d.why] || d.why || 'failed') + ': ' + d.file + (d.note ? ' -- ' + d.note : ''))
      for (const d of r.drift) console.log('   - deployed script differs from source: ' + d)
      for (const c of r.configIssues || []) console.log('   - hooks.json: ' + c)
      continue
    }
    if (name === 'ide') {
      console.log(`ide: ${r.clean ? 'clean' : 'DIRTY'}  local=${r.local}  badge=${r.badged}  unpacked=${r.unpacked}  orig=${r.hasOrig}`)
      for (const n of r.notes || []) console.log('   - ' + n)
      continue
    }
    if (name === 'cli') {
      console.log(`cli(agy): ${r.clean ? 'clean' : 'DIRTY'}  targets=${r.targets}  env=${r.env?.pending ? 'pending' : 'ok'}  armored=${(r.rows || []).filter((x) => x.armored).length}`)
      for (const row of r.rows || []) if (!row.clean) console.log('   - ' + row.file + ': ' + (row.reasons || []).join(', '))
      for (const n of r.env?.notes || []) console.log('   - ' + n)
      continue
    }
    console.log(`${name}: ${r.clean ? 'clean' : 'DIRTY'}  armored=${r.armored}  mustVanish=${r.mustVanish?.present}/${r.mustVanish?.total}  knownGone=${r.knownGone?.reappeared}/${r.knownGone?.total}`)
    for (const why of r.reasons || []) console.log('   - ' + why)
  }
  return okAll ? EXIT.OK : EXIT.ACTION
}
