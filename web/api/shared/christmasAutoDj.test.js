'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const { playlists, curatedChoices } = require('./christmasAutoDj')
const { createPartyMusicState, normalizePartyMusicState, startPartyEntry, resetPartyMusic } = require('./partyMusicState')

test('each Christmas event mode has 50 unique preferences and no Mariah Carey', () => {
  for (const mode of ['pre-party', 'after-party']) {
    assert.equal(playlists[mode].length, 50)
    assert.equal(new Set(playlists[mode].map(song => song.artist.toLowerCase() + song.title.toLowerCase())).size, 50)
    assert.ok(playlists[mode].every(song => !/mariah carey/i.test(song.artist)))
  }
})
test('Auto DJ only chooses matching catalog videos, excluding played and queued', () => {
  const songs = [
    { artist: 'Gala', title: 'Freed from Desire', videoId: 'abcdefghijk' },
    { artist: 'SNAP!', title: 'Rhythm Is a Dancer', videoId: 'lmnopqrstuv' },
    { artist: 'Unknown', title: 'Random', videoId: 'zzzzzzzzzzz' },
  ]
  assert.deepEqual(curatedChoices('after-party', songs, ['abcdefghijk']), [songs[1]])
  assert.deepEqual(curatedChoices('pre-party', songs), [])
})
test('played videos survive mode changes and storage normalization, reset clears history', () => {
  const initial = { ...createPartyMusicState(), mode: 'pre-party', enabledModes: { 'pre-party': true, 'after-party': true }, playlistId: 'seventies', queue: [{ id: 'a', videoId: 'abcdefghijk' }] }
  const started = startPartyEntry(initial, 'a')
  assert.deepEqual(started.playedVideoIds, ['abcdefghijk'])
  assert.deepEqual(normalizePartyMusicState(started).playedVideoIds, ['abcdefghijk'])
  assert.deepEqual(resetPartyMusic(started).playedVideoIds, [])
})

test('manual queue entries precede pending Auto DJ and only Auto DJ is prevented from repeating', () => {
  const { enqueuePartyVideo } = require('./partyMusicState')
  const state = { ...createPartyMusicState(), playlistId: 'seventies', playedVideoIds: ['abcdefghijk'], queue: [{ id: 'auto', videoId: 'lmnopqrstuv', requestedBy: 'Auto DJ' }] }
  const next = enqueuePartyVideo(state, { id: 'manual', videoId: 'zzzzzzzzzzz', requestedBy: 'Host' })
  assert.deepEqual(next.queue.map(entry => entry.id), ['manual', 'auto'])
  assert.equal(enqueuePartyVideo(next, { id: 'repeat', videoId: 'abcdefghijk', requestedBy: 'Host' }).queue.length, 3)
  assert.equal(enqueuePartyVideo(next, { id: 'repeat', videoId: 'abcdefghijk', requestedBy: 'Auto DJ' }), next)
  assert.equal(enqueuePartyVideo(next, { id: 'repeat', videoId: 'lmnopqrstuv', requestedBy: 'Auto DJ' }), next)
  assert.equal(enqueuePartyVideo(next, { id: 'manual', videoId: 'abcdefghijk', requestedBy: 'Host' }), next)
})
