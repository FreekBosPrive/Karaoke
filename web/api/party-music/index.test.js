'use strict'

const test = require('node:test')
const assert = require('node:assert/strict')
const handler = require('./index')
const { createPartyMusicState } = require('../shared/partyMusicState')

test('Auto DJ online fallback requires both the curated artist and title', async () => {
  const state = { ...createPartyMusicState(), playlistId: 'seventies' }
  let queries = 0
  const choice = await handler.chooseAutoDjSong('pre-party', state, {}, async () => [], async query => {
    queries++
    if (query !== 'José Feliciano Feliz Navidad') return { songs: [] }
    return { songs: [
      { videoId: 'wrong000001', artist: 'José Feliciano', title: 'Another Song' },
      { videoId: 'right000001', artist: 'Jose Feliciano', title: 'Feliz Navidad' },
    ] }
  })
  assert.equal(choice.videoId, 'right000001')
  assert.ok(queries > 0)
  const none = await handler.chooseAutoDjSong('pre-party', state, {}, async () => [], async query => ({ songs: query === 'Toto Africa' ? [{ videoId: 'wrong000001', artist: 'Toto', title: 'Hold the Line' }] : [] }))
  assert.equal(none, null)
})

test('after-party opens with a curated banger instead of resuming pre-party music', async () => {
  let row
  let karaokePlaying = false
  let catalogAvailable = true
  const table = {
    async getEntity() {
      if (!row) throw Object.assign(new Error('not found'), { statusCode: 404 })
      return row
    },
    async createEntity(entity) { row = { ...entity, etag: '1' } },
    async updateEntity(entity, _, { etag }) {
      assert.equal(etag, row.etag)
      row = { ...entity, etag: String(entity.revision) }
    },
  }
  const deps = {
    getTable: async () => table,
    listSongs: async () => catalogAvailable ? [{ videoId: 'banger00001', artist: 'Gala', title: 'Freed from Desire' }] : [],
    searchOnline: async () => ({ songs: [] }),
    readKaraoke: async () => ({ isPlaying: karaokePlaying }),
  }
  const headers = { 'x-ms-client-principal': Buffer.from(JSON.stringify({ identityProvider: 'aad', userDetails: process.env.KARAOKE_HOST_EMAIL || 'freek@freekbos.de' })).toString('base64') }
  const action = async body => {
    const context = { log: { error: error => { throw error } } }
    await handler.handlePartyMusic(context, { method: 'POST', headers, body }, deps)
    return { status: context.res.status, body: JSON.parse(context.res.body) }
  }
  await action({ type: 'mode.setEnabled', mode: 'pre-party', enabled: true })
  await action({ type: 'mode.setEnabled', mode: 'after-party', enabled: true })
  await action({ type: 'mode.set', mode: 'pre-party' })
  await action({ type: 'playlist.select', playlistId: 'seventies' })
  await action({ type: 'queue.enqueue', entryId: 'pre', videoId: 'preparty001', requestedBy: 'Auto DJ' })
  await action({ type: 'playback.startNext' })
  await action({ type: 'queue.enqueue', entryId: 'guest', videoId: 'guestsong01', requestedBy: 'Guest' })
  await action({ type: 'mode.set', mode: 'karaoke' })
  const after = await action({ type: 'mode.set', mode: 'after-party' })
  assert.deepEqual(after.body.state.queue.map(entry => entry.id), ['guest'])
  karaokePlaying = true
  assert.equal((await action({ type: 'playback.startNext' })).body.error, 'karaoke_still_playing')
  karaokePlaying = false
  catalogAvailable = false
  assert.equal((await action({ type: 'playback.startNext' })).body.error, 'after_party_opener_unavailable')
  catalogAvailable = true
  const started = (await action({ type: 'playback.startNext' })).body.state
  assert.equal(started.queue[0].videoId, 'banger00001')
  assert.equal(started.queue[0].requestedBy, 'Auto DJ')
  assert.equal(started.queue[1].id, 'guest')
  assert.equal(started.nowPlayingId, started.queue[0].id)
  assert.equal(started.afterPartyNeedsOpening, false)
  assert.equal((await action({ type: 'playback.startNext' })).body.changed, false)
})

test('only agreed modes can be selected', () => {
  const valid = handler.transition({ type: 'mode.set', mode: 'after-party' })
  assert.equal(typeof valid, 'function')
  const defaults = createPartyMusicState()
  assert.equal(valid(defaults), defaults)
  const enable = handler.transition({ type: 'mode.setEnabled', mode: 'after-party', enabled: true })
  assert.equal(valid(enable(defaults)).mode, 'after-party')
  assert.equal(handler.transition({ type: 'mode.setEnabled', mode: 'karaoke', enabled: false }), null)
  assert.equal(handler.transition({ type: 'mode.setEnabled', mode: 'after-party', enabled: 'true' }), null)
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
  assert.equal(handler.transition({ type: 'spotify.unknown' }), null)
  assert.equal(handler.transition(null), null)
})

test('party reset is host-only and clears playback while retaining configuration', async () => {
  const action = { type: 'party.reset' }
  const context = {}
  await handler(context, { method: 'POST', headers: {}, body: action })
  assert.equal(context.res.status, 403)

  const defaults = createPartyMusicState()
  const state = {
    ...defaults,
    mode: 'after-party',
    enabledModes: { 'pre-party': true, 'after-party': true },
    playlistId: 'seventies',
    overlayInterval: 30,
    queue: [{ id: 'song_123', videoId: 'abcdefghijk' }],
    nowPlayingId: 'song_123',
    playbackId: 'playing_123',
  }
  assert.deepEqual(handler.transition(action)(state), {
    ...defaults,
    enabledModes: state.enabledModes,
    playlistId: state.playlistId,
    overlayInterval: state.overlayInterval,
  })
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
  assert.equal(handler.transition({ type: 'playback.advance', playbackId: 'song_123' }), null)
  assert.equal(typeof handler.transition({ type: 'playback.advance', viewerId: 'stage_1', playbackId: 'song_123' }), 'function')
})

test('anonymous clients cannot enable an optional party mode', async () => {
  const context = {}
  await handler(context, { method: 'POST', headers: {}, body: { type: 'mode.setEnabled', mode: 'pre-party', enabled: true } })
  assert.equal(context.res.status, 403)
})

test('party queue and transport edits are host-only and validate their IDs', async () => {
  for (const action of [
    { type: 'queue.reorder', entryId: 'item1', targetEntryId: 'item2' },
    { type: 'queue.remove', entryId: 'item1' },
    { type: 'playback.startEntry', entryId: 'item2' },
    { type: 'playback.skip', playbackId: 'playing1' },
    { type: 'playback.stop' },
  ]) {
    assert.equal(typeof handler.transition(action), 'function')
    const context = {}
    await handler(context, { method: 'POST', headers: {}, body: action })
    assert.equal(context.res.status, 403)
  }
  assert.equal(handler.transition({ type: 'queue.reorder', entryId: 'item1', targetEntryId: '../bad' }), null)
  assert.equal(handler.transition({ type: 'playback.skip' }), null)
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

test('only an outdated artist or host status request checks whether Karaoke is idle', async () => {
  const release = 'a'.repeat(40)
  const old = 'b'.repeat(40)
  const host = { 'x-ms-client-principal': Buffer.from(JSON.stringify({ identityProvider: 'aad', userDetails: process.env.KARAOKE_HOST_EMAIL || 'freek@freekbos.de' })).toString('base64') }
  let playing = true
  let unavailable = false
  let reads = 0
  const deps = {
    release,
    getTable: async () => ({ getEntity: async () => { throw Object.assign(new Error('not found'), { statusCode: 404 }) } }),
    readKaraoke: async () => {
      reads++
      if (unavailable) throw new Error('Karaoke unavailable')
      return { isPlaying: playing }
    },
  }
  const status = async (query, headers = {}) => {
    const context = {}
    await handler.handlePartyMusic(context, { method: 'GET', headers, query }, deps)
    assert.equal(context.res.status, 200)
    assert.equal(context.res.headers['cache-control'], 'no-store')
    return JSON.parse(context.res.body)
  }
  assert.equal((await status({ view: 'guest-status' })).release, release)
  assert.equal((await status({ view: 'guest-status', release })).refreshReady, undefined)
  assert.equal((await status({ release: old })).release, undefined)
  assert.equal(reads, 0)
  assert.equal((await status({ view: 'guest-status', release: old })).refreshReady, false)
  playing = false
  assert.equal((await status({ release: old }, host)).refreshReady, true)
  unavailable = true
  assert.equal((await status({ view: 'guest-status', release: old })).refreshReady, false)
  assert.equal(reads, 3)
})

test('host, guest, and leased Stage share only party state and disabling returns to Karaoke', async () => {
  let row
  const table = {
    async getEntity(partition, key) {
      assert.equal(partition, 'party-music')
      assert.equal(key, 'state')
      if (!row) throw Object.assign(new Error('not found'), { statusCode: 404 })
      return row
    },
    async createEntity(entity) { row = { ...entity, etag: '1' } },
    async updateEntity(entity, _, { etag }) {
      assert.equal(etag, row.etag)
      row = { ...entity, etag: String(entity.revision) }
    },
  }
  const videos = ['abcdefghijk', 'bcdefghijkl']
  let karaokePlaying = false
  let enablePrePartyCuration = false
  const deps = {
    release: null,
    getTable: async () => table,
    listSongs: async partition => partition === 'seventies' ? videos.map(videoId => ({ videoId })) : [],
    lookupSong: async (partition, id) => partition === 'seventies' && videos.includes(id),
    searchOnline: async (query, _, seconds) => ({ available: true, songs: query === 'Gala Freed from Desire' ? [{ videoId: 'djcurated01', artist: 'Gala', title: 'Freed from Desire', durationSeconds: 240 }] : enablePrePartyCuration && query === 'Wham! Last Christmas' ? [{ videoId: 'djcurated02', artist: 'Wham!', title: 'Last Christmas', durationSeconds: 240 }] : enablePrePartyCuration && query === 'Chris Rea Driving Home for Christmas' ? [{ videoId: 'djcurated03', artist: 'Chris Rea', title: 'Driving Home for Christmas', durationSeconds: 240 }] : enablePrePartyCuration && query === 'ABBA Dancing Queen' ? [{ videoId: 'djcurated04', artist: 'ABBA', title: 'Dancing Queen', durationSeconds: 240 }] : [query, seconds] }),
    verifySong: (proof, id) => proof === 'verified' && id === 'notinlist01' ? { videoId: id, title: 'Online track', artist: 'Online artist', durationSeconds: 300 } : null,
    ownsStage: async id => id === 'leased_stage',
    readKaraoke: async () => ({ isPlaying: karaokePlaying, history: [{ id: 'performance_1', singerName: 'Winner', singerDeviceId: 'private_device', score: 42,
      finishedAt: '2026-12-03T20:00:00Z', song: { title: 'Winner’s song', youtubeId: 'cdefghijklm' } }] }),
  }
  const host = { 'x-ms-client-principal': Buffer.from(JSON.stringify({ identityProvider: 'aad', userDetails: process.env.KARAOKE_HOST_EMAIL || 'freek@freekbos.de' })).toString('base64') }
  const call = async (method, body, headers = {}, query) => {
    const context = { log: { error: error => { throw error } } }
    await handler.handlePartyMusic(context, { method, headers, body, query }, deps)
    return { status: context.res.status, body: JSON.parse(context.res.body) }
  }
  const action = body => call('POST', body, host)
  const autoFill = (playbackId, overrides) => call('POST', { type: 'queue.autoFill', viewerId: 'leased_stage', playbackId, remainingSeconds: 30, ...overrides })
  const request = videoId => call('POST', { type: 'queue.request', deviceId: 'phone', requestedBy: 'Guest', videoId })
  assert.equal((await request(videos[0])).status, 409)
  await action({ type: 'mode.setEnabled', mode: 'pre-party', enabled: true })
  await action({ type: 'mode.set', mode: 'pre-party' })
  await action({ type: 'playlist.select', playlistId: 'seventies' })
  assert.equal((await request('notinlist01')).status, 409)
  for (const id of videos) assert.equal((await request(id)).status, 200)
  const playing = (await action({ type: 'playback.startNext' })).body.state
  assert.equal(playing.queue[0].videoId, videos[0])
  assert.equal((await autoFill(playing.playbackId)).body.changed, false)
  const stage = await call('GET')
  assert.equal(stage.body.state.queue[0].deviceId, undefined)
  const finish = { type: 'playback.advance', playbackId: playing.playbackId }
  assert.equal((await call('POST', { ...finish, viewerId: 'wrong_stage' })).status, 403)
  const advance = () => call('POST', { ...finish, viewerId: 'leased_stage' })
  const advanced = (await advance()).body.state
  assert.equal(advanced.queue[0].videoId, videos[1])
  assert.equal(advanced.nowPlayingId, advanced.queue[0].id)
  assert.equal((await advance()).body.changed, false)
  assert.equal((await autoFill(advanced.playbackId, { remainingSeconds: 30.1 })).status, 400)
  assert.equal((await autoFill(advanced.playbackId, { viewerId: 'wrong_stage' })).status, 403)
  assert.equal((await autoFill(playing.playbackId)).body.changed, false)
  karaokePlaying = true
  assert.equal((await autoFill(advanced.playbackId)).body.changed, false)
  karaokePlaying = false
  const filled = await autoFill(advanced.playbackId)
  assert.equal(filled.body.changed, false)
  assert.equal(filled.body.state.queue.length, 1)
  assert.equal((await autoFill(advanced.playbackId)).body.changed, false)
  assert.equal((await autoFill(advanced.playbackId)).body.changed, false)
  const disabled = (await action({ type: 'mode.setEnabled', mode: 'pre-party', enabled: false })).body.state
  assert.equal(disabled.mode, 'karaoke')
  assert.equal(disabled.playbackId, null)
  assert.equal(disabled.queue.length, 1)
  assert.equal((await call('GET', undefined, {}, { view: 'guest' })).body.open, false)
  const search = () => call('GET', undefined, {}, { view: 'guest-search', q: 'Online track' })
  const onlineRequest = () => call('POST', { type: 'queue.request', videoId: 'notinlist01', deviceId: 'online_guest', requestedBy: 'Guest', proof: 'verified' })
  assert.equal((await search()).status, 409)
  assert.equal((await onlineRequest()).status, 409)
  await action({ type: 'mode.setEnabled', mode: 'after-party', enabled: true })
  const after = (await action({ type: 'mode.set', mode: 'after-party' })).body.state
  const guestCatalog = (await call('GET', undefined, {}, { view: 'guest' })).body
  assert.equal(guestCatalog.open, true)
  assert.deepEqual(guestCatalog.songs.map(song => song.videoId), videos)
  assert.equal((await request('notinlist01')).status, 409)
  const results = { view: 'results', session: after.afterPartyId }
  const stageHeaders = { 'x-karaoke-viewer': 'leased_stage' }
  assert.equal((await call('GET', undefined, {}, results)).status, 403)
  assert.equal((await call('GET', undefined, stageHeaders, { ...results, session: 'old_session' })).status, 409)
  const { performances, standings } = (await call('GET', undefined, stageHeaders, results)).body
  assert.deepEqual(standings, [{ id: 'performance_1', singerName: 'Winner', songTitle: 'Winner’s song', score: 42 }])
  assert.deepEqual(performances, standings)
  assert.equal((await call('GET', undefined, {}, { view: 'encores' })).status, 403)
  assert.equal((await call('GET', undefined, host, { view: 'encores' })).body.encore.length, 1)
  assert.equal((await call('POST', { type: 'overlay.show', kind: 'fullscreen' })).status, 403)
  assert.equal((await action({ type: 'overlay.show', kind: 'fullscreen' })).body.state.overlay.kind, 'fullscreen')
  assert.equal((await action({ type: 'overlay.interval', seconds: 1 })).status, 400)
  assert.equal((await action({ type: 'encore.start', performanceId: 'not_the_winner' })).status, 409)
  const encore = (await action({ type: 'encore.start', performanceId: 'performance_1' })).body.state.encore
  assert.equal(encore.youtubeId, 'cdefghijklm')
  const resume = await call('POST', { type: 'playback.advance', viewerId: 'leased_stage', playbackId: encore.playbackId })
  assert.equal(resume.body.state.encore, null)
  assert.equal(resume.body.state.nowPlayingId, disabled.queue[0].id)
  assert.equal((await autoFill(resume.body.state.playbackId)).body.changed, true)
  const autoAdvance = await call('POST', { type: 'playback.advance', viewerId: 'leased_stage', playbackId: resume.body.state.playbackId })
  assert.equal(autoAdvance.body.state.queue[0].videoId, 'djcurated01')
  assert.equal(autoAdvance.body.state.nowPlayingId, autoAdvance.body.state.queue[0].id)
  assert.equal((await request(videos[0])).status, 200)
  assert.equal((await request(videos[1])).status, 200)
  const repeated = (await call('GET', undefined, host)).body.state.queue.filter(entry => entry.deviceId === 'phone')
  for (const entry of repeated) await action({ type: 'queue.remove', entryId: entry.id })
  assert.deepEqual((await call('GET', undefined, {}, { view: 'guest-status' })).body,
    { mode: 'after-party', open: true, queuedVideoIds: ['djcurated01'], nowPlayingVideoId: 'djcurated01', queuedSongs: [{ videoId: 'djcurated01', artist: 'Gala', title: 'Freed from Desire', durationSeconds: 240 }] })
  assert.equal((await call('GET', undefined, host)).body.state.queue[0].requestedBy, 'Auto DJ')
  assert.deepEqual((await search()).body, { available: true, songs: ['Online track', 300] })
  const setLimit = { type: 'search.setMaxVideoSeconds', seconds: 299 }
  assert.equal((await call('POST', setLimit)).status, 403)
  assert.equal((await action({ ...setLimit, seconds: 60 })).status, 400)
  assert.equal((await action(setLimit)).body.state.maxOnlineVideoSeconds, 299)
  assert.deepEqual((await search()).body, { available: true, songs: ['Online track', 299] })
  assert.equal((await onlineRequest()).status, 409)
  assert.equal((await action({ ...setLimit, seconds: 300 })).status, 200)
  assert.equal((await onlineRequest()).status, 200)
  assert.deepEqual((await call('GET', undefined, {}, { view: 'guest-status' })).body.queuedSongs,
    [{ videoId: 'djcurated01', artist: 'Gala', title: 'Freed from Desire', durationSeconds: 240 }, { videoId: 'notinlist01', title: 'Online track', artist: 'Online artist', durationSeconds: 300 }])
  await action({ type: 'playback.stop' })
  assert.equal((await autoFill(autoAdvance.body.state.playbackId)).body.changed, false)
  assert.equal((await call('POST', { type: 'playback.advance', viewerId: 'leased_stage', playbackId: encore.playbackId })).body.changed, false)
  await action({ type: 'mode.setEnabled', mode: 'after-party', enabled: false })
  assert.equal((await request(videos[1])).status, 409)
  await action({ type: 'mode.setEnabled', mode: 'pre-party', enabled: true })
  await action({ type: 'mode.set', mode: 'pre-party' })
  assert.equal((await search()).status, 200)

  enablePrePartyCuration = true
  for (const mode of ['pre-party', 'after-party']) {
    await action({ type: 'party.reset' })
    await action({ type: 'mode.setEnabled', mode, enabled: true })
    await action({ type: 'mode.set', mode })
    const start = { type: 'playback.startNext' }
    karaokePlaying = true
    const blocked = await action(start)
    if (mode === 'after-party') assert.equal(blocked.body.error, 'karaoke_still_playing')
    else assert.equal(blocked.body.changed, false)
    karaokePlaying = false
    const started = (await action(start)).body.state
    assert.equal(started.queue.length, 1)
    assert.equal(started.queue[0].requestedBy, 'Auto DJ')
    assert.equal(started.nowPlayingId, started.queue[0].id)

    const skip = { type: 'playback.skip', playbackId: started.playbackId }
    const skipped = (await action(skip)).body.state
    assert.equal(skipped.queue.length, 1)
    assert.notEqual(skipped.queue[0].videoId, started.queue[0].videoId)
    assert.equal(skipped.queue[0].requestedBy, 'Auto DJ')
    assert.equal(skipped.nowPlayingId, skipped.queue[0].id)
    assert.equal(skipped.crossfadeFromId, started.playbackId)
    assert.equal((await action(skip)).body.changed, false)
  }
})
