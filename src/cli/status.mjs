import { collectStatus, statusLines } from '../report/status.mjs'
import { EXIT } from '../util/args.mjs'

export function run(cfg, { flags = {} } = {}) {
  let s
  try {
    s = collectStatus(cfg)
  } catch (e) {
    const msg = e?.message || String(e)
    if (flags?.json) {
      console.log(JSON.stringify({ ok: false, error: msg, reds: [{ code: 'statusError', detail: msg }] }, null, 2))
    } else {
      console.log('WARN status check failed  [' + msg + ']')
    }
    return EXIT.ACTION
  }
  if (flags?.json) { console.log(JSON.stringify(s, null, 2)); return s.reds.length ? EXIT.ACTION : EXIT.OK }
  for (const line of statusLines(s)) console.log(line)
  return s.reds.length ? EXIT.ACTION : EXIT.OK
}
