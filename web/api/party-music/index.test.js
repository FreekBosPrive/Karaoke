'use strict'

const test = require('node:test')
const assert = require('node:assert/strict')
const handler = require('./index')

test('only agreed modes can be selected', () => {
  const valid = handler.transition({ type: 'mode.set', mode: 'after-party' })
  assert.equal(typeof valid, 'function')
  assert.equal(valid({ mode: 'karaoke' }).mode, 'after-party')
  assert.equal(handler.transition({ type: 'mode.set', mode: 'unknown' }), null)
})

test('playlist selection validates identifiers', () => {
  assert.equal(handler.transition({ type: 'playlist.select', playlistId: '' }), null)
  assert.equal(handler.transition({ type: 'playlist.select', playlistId: 'x'.repeat(101) }), null)
  const transition = handler.transition({ type: 'playlist.select', playlistId: 'seventies' })
  const state = { mode: 'pre-party', playlistId: null, queue: [] }
  assert.equal(transition(state).playlistId, 'seventies')
})

test('spotify actions are restricted to known transitions', () => {
  assert.equal(typeof handler.transition({ type: 'spotify.start' }), 'function')
  assert.equal(typeof handler.transition({ type: 'spotify.resume' }), 'function')
  assert.equal(handler.transition({ type: 'party.reset' }), null)
  assert.equal(handler.transition(null), null)
})

test('host authentication rejects absent or non-matching principal', () => {
  assert.equal(handler.isHost({ headers: {} }), false)
  const principal = value => ({ headers: { 'x-ms-client-principal': Buffer.from(JSON.stringify(value)).toString('base64') } })
  assert.equal(handler.isHost(principal({ identityProvider: 'aad', userDetails: 'other@example.com' })), false)
  assert.equal(handler.isHost(principal({ identityProvider: 'anonymous', userDetails: 'freek@freekbos.de' })), false)
})

test('host playback transitions validate completed entry', () => {
  assert.equal(typeof handler.transition({ type: 'playback.startNext' }), 'function')
  assert.equal(handler.transition({ type: 'playback.finished', entryId: '../invalid' }), null)
  assert.equal(typeof handler.transition({ type: 'playback.finished', entryId: 'song_123' }), 'function')
})

test('host queue action accepts valid YouTube identifiers and rejects malformed input', () => {
  const action = { type: 'queue.enqueue', entryId: 'request_1', videoId: 'abcdefghijk', requestedBy: 'Guest' }
  const apply = handler.transition(action)
  assert.equal(typeof apply, 'function')
  const state = { mode: 'pre-party', playlistId: 'seventies', queue: [], nowPlayingId: null, spotifyTakeover: false }
  assert.equal(apply(state).queue[0].videoId, 'abcdefghijk')
  assert.equal(handler.transition({ ...action, videoId: 'invalid' }), null)
  assert.equal(handler.transition({ ...action, entryId: '../bad' }), null)
  assert.equal(handler.transition({ ...action, requestedBy: 'x'.repeat(81) }), null)
})
