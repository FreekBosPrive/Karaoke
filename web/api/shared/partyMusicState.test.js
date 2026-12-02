'use strict'

const test = require('node:test')
const assert = require('node:assert/strict')
const { createPartyMusicState, normalizePartyMusicState, changeMode, selectPlaylist, enqueuePartyVideo, startNextPartyVideo, finishPartyVideo, startSpotifyTakeover, resumeFromSpotify } = require('./partyMusicState')

test('party state defaults to karaoke and normalizes legacy or malformed data', () => {
  assert.equal(createPartyMusicState().mode, 'karaoke')
  assert.deepEqual(normalizePartyMusicState(null), createPartyMusicState())
  assert.equal(normalizePartyMusicState({ mode: 'invalid', queue: {} }).mode, 'karaoke')
})

test('party queue remains independent and playlist changes clear only party queue', () => {
  const karaoke = { queue: [{ id: 'karaoke-1' }], score: 100 }
  let state = changeMode(createPartyMusicState(), 'pre-party')
  state = selectPlaylist(state, 'seventies')
  state = enqueuePartyVideo(state, { id: 'party-1', videoId: 'youtube-1', requestedBy: 'Guest' })
  assert.equal(state.queue.length, 1)
  assert.equal(startNextPartyVideo(state).nowPlayingId, 'party-1')
  assert.deepEqual(karaoke, { queue: [{ id: 'karaoke-1' }], score: 100 })
  assert.equal(selectPlaylist(state, 'seventies'), state)
  assert.equal(selectPlaylist(state, 'seventies').queue.length, 1)
  assert.deepEqual(selectPlaylist(state, 'eighties').queue, [])
})

test('spotify takeover skips interrupted video and resumes with next', () => {
  let state = selectPlaylist(changeMode(createPartyMusicState(), 'after-party'), 'seventies')
  state = enqueuePartyVideo(state, { id: 'first', videoId: 'v1' })
  state = enqueuePartyVideo(state, { id: 'second', videoId: 'v2' })
  state = startNextPartyVideo(state)
  state = startSpotifyTakeover(state)
  assert.equal(state.spotifyTakeover, true)
  assert.deepEqual(state.queue.map(x => x.id), ['second'])
  assert.equal(startNextPartyVideo(state), state)
  state = startNextPartyVideo(resumeFromSpotify(state))
  assert.equal(state.nowPlayingId, 'second')
  assert.equal(finishPartyVideo(state, 'wrong'), state)
  assert.deepEqual(finishPartyVideo(state, 'second').queue, [])
})
