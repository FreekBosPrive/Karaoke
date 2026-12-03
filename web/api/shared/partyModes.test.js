'use strict'

const test = require('node:test')
const assert = require('node:assert/strict')
const { MODES, isPartyMode, getPartyMode, setPartyMode } = require('./partyModes')

test('legacy karaoke state defaults to karaoke without mutation', () => {
  const state = { queue: [{ id: 'a' }] }
  assert.equal(getPartyMode(state), MODES.KARAOKE)
  assert.deepEqual(state, { queue: [{ id: 'a' }] })
  assert.equal(getPartyMode(null), MODES.KARAOKE)
})

test('only the three agreed modes are accepted', () => {
  for (const mode of Object.values(MODES)) assert.equal(isPartyMode(mode), true)
  for (const mode of ['', 'party', 'Karaoke', null, undefined, 1]) assert.equal(isPartyMode(mode), false)
})

test('switching mode preserves unrelated state and leaves original untouched', () => {
  const state = { queue: [{ id: 'a' }], leaderboard: [{ singer: 'A' }] }
  const next = setPartyMode(state, MODES.PRE_PARTY)
  assert.equal(next.mode, MODES.PRE_PARTY)
  assert.equal(next.queue, state.queue)
  assert.equal(next.leaderboard, state.leaderboard)
  assert.equal(state.mode, undefined)
  assert.equal(setPartyMode(next, MODES.PRE_PARTY), next)
  assert.equal(setPartyMode(next, 'unknown'), next)
  assert.equal(getPartyMode(setPartyMode(next, MODES.AFTER_PARTY)), MODES.AFTER_PARTY)
})
