import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import { findBattlePair, finishBattle, handoffBattle, proposeBattle, respondToBattle, scoreBattle, startBattle } from './battle.ts'

const john = { entryId: 'q1', deviceId: 'd1', name: 'John', fighter: 'male' as const }
const mary = { entryId: 'q2', deviceId: 'd2', name: 'Mary', fighter: 'female' as const }
function invitation() {
  const battle = proposeBattle('b1', 'song1', john, mary)
  assert.ok(battle)
  return battle
}
function performing() {
  let b = invitation()
  b = respondToBattle(b, 'd1', 'accept')
  b = respondToBattle(b, 'd2', 'accept')
  return startBattle(b)
}
test('rejecting a challenge does not create a performance', () => {
  const b = respondToBattle(invitation(), 'd2', 'decline')
  assert.equal(b.status, 'declined')
  assert.equal(startBattle(b), b)
})
test('both participants must accept and reactions follow the microphone', () => {
  let b = invitation()
  b = respondToBattle(b, 'd1', 'accept')
  assert.equal(b.status, 'inviting')
  b = respondToBattle(b, 'd2', 'accept')
  assert.equal(b.status, 'confirmed')
  b = startBattle(b)
  assert.equal(b.activeSinger, 0)
  b = scoreBattle(b, 3)
  b = scoreBattle(handoffBattle(b, 1), -4)
  assert.deepEqual(b.scores, [3, 0])
  b = scoreBattle(b, 5)
  assert.deepEqual(b.scores, [3, 5])
  assert.equal(finishBattle(b).winner, 1)
  assert.equal(finishBattle(b).awardedPoints, 8)
})
test('the defender takes both scores on a tie, including zero', () => {
  for (const points of [0, 4]) {
    const battle = scoreBattle(handoffBattle(scoreBattle(performing(), points), 1), points)
    const finished = finishBattle(battle)
    assert.equal(finished.status, 'finished')
    assert.equal(finished.winner, 0)
    assert.equal(finished.awardedPoints, points * 2)
  }
})
test('same device cannot battle itself', () => {
  assert.equal(proposeBattle('b1', 'song1', john, { ...mary, deviceId: john.deviceId }), null)
})

test('invalid identities and missing queue entries cannot create battles', () => {
  assert.equal(proposeBattle('b1', 'song1', { ...john, entryId: '' }, mary), null)
  assert.equal(proposeBattle('b1', 'song1', { ...john, name: ' ' }, mary), null)
})
test('invalid runtime decisions and handoffs are ignored', () => {
  const invited = invitation()
  assert.equal(respondToBattle(invited, 'd1', 'maybe' as 'accept'), invited)
  const performingBattle = performing()
  assert.equal(handoffBattle(performingBattle, 9 as 0), performingBattle)
})
test('a winner is finalized only once', () => {
  const battle = finishBattle(scoreBattle(performing(), 1))
  assert.equal(battle.status, 'finished')
  assert.equal(battle.awardedPoints, 1)
  assert.equal(finishBattle(battle), battle)
  assert.equal(scoreBattle(battle, 1), battle)
})

test('battle pairing matches only queued requests from distinct devices', () => {
  const queue = [
    { id: 'q1', songId: 'song1', singerDeviceId: 'd1', singerName: 'John', status: 'queued' },
    { id: 'q2', songId: 'song2', singerDeviceId: 'd2', singerName: 'Mary', status: 'queued' },
    { id: 'q3', songId: 'song1', singerDeviceId: 'd1', singerName: 'John', status: 'queued' },
    { id: 'q4', songId: 'song1', singerDeviceId: 'd2', singerName: 'Mary', status: 'queued' },
  ]
  assert.deepEqual(findBattlePair(queue), ['q1', 'q4'])
  assert.deepEqual(findBattlePair(queue, new Set(['q1'])), ['q3', 'q4'])
  assert.equal(findBattlePair(queue, new Set(['q1', 'q3'])), null)
  assert.equal(findBattlePair(queue.map(entry => ({ ...entry, status: 'playing' }))), null)
})
