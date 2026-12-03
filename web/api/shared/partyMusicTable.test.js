'use strict'

const test = require('node:test')
const assert = require('node:assert/strict')
const { readPartyMusic, changePartyMusic, readPartySongs } = require('./partyMusicTable')
const { changeMode, setModeEnabled } = require('./partyMusicState')

test('missing separate party music row starts in karaoke mode', async () => {
  const table = { getEntity: async () => { throw Object.assign(new Error('not found'), { statusCode: 404 }) } }
  const result = await readPartyMusic(table)
  assert.equal(result.state.mode, 'karaoke')
  assert.equal(result.revision, 0)
})

test('party catalog returns stars for verified listener counts and leaves unknown songs unrated', async () => {
  const counts = [undefined, -1n, '100', 100.5, 0n, 9n, 10n, 99n, 100n, 999n, 1_000n, 9_999n, 10_000n, 100_000]
  const table = {
    async *listEntities({ queryOptions }) {
      assert.equal(queryOptions.filter, "PartitionKey eq 'seventies'")
      assert.ok(queryOptions.select.includes('listenBrainzListenerCount'))
      for (const [index, count] of counts.entries()) {
        const suffix = String(index).padStart(2, '0')
        const videoId = `partySong${suffix}`
        yield { rowKey: videoId, videoId, artist: 'Artist', title: `Title ${suffix}`, listenBrainzListenerCount: count, youtubeViewCount: 1_000_000n }
      }
    },
  }
  const songs = await readPartySongs('seventies', () => table)
  assert.deepEqual(songs.map(song => song.popularityStars), [undefined, undefined, undefined, undefined, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5])
  assert.deepEqual(songs[12], { videoId: 'partySong12', artist: 'Artist', title: 'Title 12', popularityStars: 5 })
  assert.equal(Object.hasOwn(songs[0], 'popularityStars'), false)
  assert.deepEqual(await readPartySongs('unknown', () => assert.fail('unknown playlist reached storage')), [])
})

test('creates and updates only separate party-music partition', async () => {
  let row = null
  const calls = []
  const table = {
    async getEntity() {
      if (!row) throw Object.assign(new Error('not found'), { statusCode: 404 })
      return row
    },
    async createEntity(entity) {
      calls.push(entity)
      row = { ...entity, etag: 'v1' }
    },
    async updateEntity(entity, operation, options) {
      assert.equal(operation, 'Replace')
      assert.equal(options.etag, 'v1')
      calls.push(entity)
      row = { ...entity, etag: 'v2' }
    },
  }
  const first = await changePartyMusic(table, state => changeMode(setModeEnabled(state, 'pre-party', true), 'pre-party'))
  const second = await changePartyMusic(table, state => changeMode(setModeEnabled(state, 'after-party', true), 'after-party'))
  assert.equal(first.revision, 1)
  assert.equal(second.revision, 2)
  assert.deepEqual(calls.map(call => call.partitionKey), ['party-music', 'party-music'])
  assert.deepEqual(calls.map(call => call.rowKey), ['state', 'state'])
  const saved = (await readPartyMusic(table)).state
  assert.equal(saved.mode, 'after-party')
  assert.deepEqual(saved.enabledModes, { 'pre-party': true, 'after-party': true })
})
