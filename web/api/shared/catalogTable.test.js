const assert = require('node:assert/strict')
const { test } = require('node:test')
const { findSong, readCatalog, readCatalogData } = require('./catalogTable')

const row = { rowKey: 'video_id001', artist: ' Artist ', title: ' Title ' }
const song = { id: row.rowKey, youtubeId: row.rowKey, artist: 'Artist', title: 'Title' }

test('catalog reads validated, sorted song metadata across table pages', async () => {
  const table = {
    async *listEntities({ queryOptions }) {
      assert.equal(queryOptions.filter, "PartitionKey eq 'karafun'")
      yield { ...row, rowKey: 'video_id002', artist: 'Second' }
      yield { ...row, rowKey: 'bad' }
      yield row
    },
  }
  assert.deepEqual(await readCatalog(() => table), [song, { ...song, id: 'video_id002', youtubeId: 'video_id002', artist: 'Second' }])
})

test('queue lookup validates the ID and distinguishes missing songs from table errors', async () => {
  assert.deepEqual(await findSong(row.rowKey, () => ({ getEntity: async (partition, id) => {
    assert.equal(partition, 'karafun')
    assert.equal(id, row.rowKey)
    return row
  } })), song)
  assert.equal(await findSong('bad/id', () => assert.fail('invalid ID reached the table')), undefined)
  const notFound = code => () => ({ getEntity: async () => { throw Object.assign(new Error(code), { statusCode: 404, code }) } })
  assert.equal(await findSong(row.rowKey, notFound('ResourceNotFound')), undefined)
  await assert.rejects(findSong(row.rowKey, notFound('TableNotFound')), /TableNotFound/)
})

test('original recordings are validated and deduplicated without changing artist or queue metadata', async () => {
  const table = {
    async *listEntities({ queryOptions }) {
      assert.ok(queryOptions.select.includes('originalYoutubeId'))
      yield { ...row, originalYoutubeId: 'original001' }
      yield { ...row, rowKey: 'video_id002', originalYoutubeId: 'original001' }
      yield { ...row, rowKey: 'video_id003', originalYoutubeId: 'video_id003' }
      yield { ...row, rowKey: 'video_id004', originalYoutubeId: 'not-an-id' }
    },
  }
  const { songs, originals } = await readCatalogData(() => table)
  assert.equal(songs.length, 4)
  assert.deepEqual(songs[0], song)
  assert.deepEqual(originals, [{ youtubeId: 'original001', artist: 'Artist', title: 'Title' }])
})
