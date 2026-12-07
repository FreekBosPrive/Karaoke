import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import { closeBattleVote, findBattlePair, handoffBattle, openBattleVote, proposeBattle, respondToBattle, startBattle, voteBattle } from './battle.ts'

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
test('both participants must accept and cannot vote on their own battle', () => {
  let b = invitation()
  b = respondToBattle(b, 'd1', 'accept')
  assert.equal(b.status, 'inviting')
  b = respondToBattle(b, 'd2', 'accept')
  assert.equal(b.status, 'confirmed')
  b = startBattle(b)
  assert.equal(handoffBattle(b, 1).activeSinger, 1)
  assert.equal(handoffBattle(b, 'both').activeSinger, 'both')
  b = openBattleVote(b)
  assert.equal(voteBattle(b, 'd1', 0), b)
  b = voteBattle(b, 'audience1', 0)
  assert.equal(voteBattle(b, 'audience1', 1), b)
})
test('tiebreak retains all votes for winner takes all', () => {
  let b = openBattleVote(performing())
  b = voteBattle(b, 'audience1', 0)
  b = voteBattle(b, 'audience2', 1)
  b = closeBattleVote(b)
  assert.equal(b.status, 'tiebreak')
  assert.equal(b.totalVotes, 2)
  assert.equal(closeBattleVote(b), b)
  b = voteBattle(b, 'audience1', 1)
  b = closeBattleVote(b)
  assert.equal(b.status, 'finished')
  assert.equal(b.winner, 1)
  assert.equal(b.awardedPoints, 3)
})
test('same device cannot battle itself', () => {
  assert.equal(proposeBattle('b1', 'song1', john, { ...mary, deviceId: john.deviceId }), null)
})

test('invalid identities and missing queue entries cannot create battles', () => {
  assert.equal(proposeBattle('b1', 'song1', { ...john, entryId: '' }, mary), null)
  assert.equal(proposeBattle('b1', 'song1', { ...john, name: ' ' }, mary), null)
})
test('invalid runtime decisions and votes are ignored', () => {
  const invited = invitation()
  assert.equal(respondToBattle(invited, 'd1', 'maybe' as 'accept'), invited)
  const performingBattle = performing()
  assert.equal(handoffBattle(performingBattle, 9 as 0), performingBattle)
  const voting = openBattleVote(performingBattle)
  assert.equal(voteBattle(voting, 'audience1', 7 as 0), voting)
})
test('a winner is finalized only once', () => {
  let battle = openBattleVote(performing())
  battle = voteBattle(battle, 'audience1', 0)
  battle = closeBattleVote(battle)
  assert.equal(battle.status, 'finished')
  assert.equal(battle.awardedPoints, 1)
  assert.equal(closeBattleVote(battle), battle)
  assert.equal(voteBattle(battle, 'audience2', 1), battle)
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
