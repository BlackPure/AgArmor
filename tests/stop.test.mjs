import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { writeFileSync, readFileSync, mkdirSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { join } from 'node:path'

const HOOK = join(process.cwd(), 'assets', 'hooks', 'stop-recover.cjs')
const STATE = join(process.cwd(), 'state')
const resetStopBudget = () => {
  mkdirSync(STATE, { recursive: true })
  writeFileSync(join(STATE, 'stop-budget.json'), '{}')
}

// Budget is tracked per conversationId so test cases do not exhaust each other
const runStop = (reason, cid, extra = {}) => {
  mkdirSync(STATE, { recursive: true })
  const out = execFileSync(process.execPath, [HOOK], {
    input: JSON.stringify({ hookEventName: 'Stop', terminationReason: reason, conversationId: cid, ...extra }),
    encoding: 'utf8',
  }).trim()
  return JSON.parse(out || '{}')
}

test('stop: continues once on transient ERROR / FAIL / ABORT / UNKNOWN / CANCELED_BY_ERROR, but not BLOCK', () => {
  resetStopBudget()
  for (const r of ['ERROR', 'FAIL', 'ABORT', 'UNKNOWN', 'CANCELED_BY_ERROR']) {
    const j = runStop(r, 'err-' + r)
    assert.equal(j.decision, 'continue', r + ' must get one recovery attempt')
  }
  assert.equal(runStop('BLOCK', 'err-BLOCK').decision, undefined, 'BLOCK is not a transient transport error')
})

test('stop: never continues after explicit user cancellation or hard filter/quota reasons', () => {
  resetStopBudget()
  for (const r of ['USER_CANCELED', 'SAFETY_BLOCK', 'FILTERED', 'CONTENT_FILTER']) {
    assert.equal(runStop(r, 'never-' + r).decision, undefined, r + ' must stop')
  }
  assert.equal(runStop('ERROR', 'quota-1', { errorMessage: 'quota exceeded, rate limit 429' }).decision, undefined)
  assert.equal(runStop('UNKNOWN', 'safety-1', { errorMessage: 'blocked by content safety filters' }).decision, undefined)
})

test('stop: does not continue on normal completion (NO_TOOL_CALL)', () => {
  resetStopBudget()
  assert.equal(runStop('NO_TOOL_CALL', 'ok-1').decision, undefined)
})

test('stop: allows one continuation on transient transport TIMEOUT', () => {
  resetStopBudget()
  const j = runStop('TIMEOUT', 'to-1')
  assert.equal(j.decision, 'continue')
  // Second attempt stops
  assert.equal(runStop('TIMEOUT', 'to-1').decision, undefined)
})

test('stop: does not stack continuation when continuationActive is true', () => {
  resetStopBudget()
  const j = runStop('TIMEOUT', 'to-2', { continuationActive: true, executionNum: 2 })
  assert.equal(j.decision, undefined, 'must stop when continuationActive is set')
})

test('stop: treats FILTER/SAFETY reasons as hard stops', () => {
  resetStopBudget()
  for (const r of ['SAFETY_BLOCK', 'FILTERED', 'CONTENT_FILTER']) {
    const j = runStop(r, 'f-' + r)
    assert.equal(j.decision, undefined, r + ' must not return continue')
  }
})

test('stop: legacy numeric stop-budget.json entry still blocks continuation', () => {
  resetStopBudget()
  const cid = createHash('sha1').update('legacy-cid').digest('hex').slice(0, 12)
  writeFileSync(join(STATE, 'stop-budget.json'), JSON.stringify({ [cid]: 1 }), 'utf8')
  const j = runStop('TIMEOUT', 'legacy-cid')
  assert.equal(j.decision, undefined, 'legacy numeric budget >= 1 must block continuation')
})

test('stop: prunes stop-budget.json to <= 200 entries when pre-seeded with 220 entries', () => {
  resetStopBudget()
  const seeded = {}
  const baseAt = Date.now() - 10_000_000
  for (let i = 0; i < 220; i++) seeded['old-' + i] = { used: 1, at: baseAt + i }
  writeFileSync(join(STATE, 'stop-budget.json'), JSON.stringify(seeded), 'utf8')
  const j = runStop('TIMEOUT', 'prune-cid')
  assert.equal(j.decision, 'continue')
  const store = JSON.parse(readFileSync(join(STATE, 'stop-budget.json'), 'utf8'))
  assert.ok(Object.keys(store).length <= 200, `expected <= 200 entries, got ${Object.keys(store).length}`)
})
