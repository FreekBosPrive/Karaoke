const assert = require('node:assert/strict')
const test = require('node:test')
const { discoverSongs, issueSongProof, readSongProof, reserveSearch } = require('./partySongSearch')

test('discovery filters YouTube candidates and accepts only provider IDs selected by the classifier', async () => {
  const ids = ['abcdefghijk', 'bcdefghijkl', 'cdefghijklm', 'defghijklmn', 'efghijklmno', 'fghijklmnop', 'ghijklmnopq', 'hijklmnopqr']
  const video = (id, title, extra = {}) => ({ id, snippet: { title, channelTitle: 'ABBA', categoryId: '10', liveBroadcastContent: 'none' },
    status: { privacyStatus: 'public', uploadStatus: 'processed', embeddable: true }, contentDetails: { duration: 'PT3M42S' }, ...extra })
  const fetcher = async (url, options) => {
    if (url.pathname?.endsWith('/search')) {
      assert.equal(url.searchParams.get('videoCategoryId'), '10')
      assert.equal(options.headers['x-goog-api-key'], 'youtube-test-key')
      return Response.json({ items: ids.map(videoId => ({ id: { videoId } })) })
    }
    if (url.pathname?.endsWith('/videos')) return Response.json({ items: [
      video(ids[0], 'ABBA - Dancing Queen (Official Music Video)'),
      video(ids[1], 'ABBA - Dancing Queen (Karaoke)'),
      video(ids[2], 'ABBA - Mamma Mia (Official Music Video)', { contentDetails: { duration: 'PT3M', regionRestriction: { blocked: ['DE'] } } }),
      video(ids[3], 'ABBA - Waterloo (Official Music Video)', { status: { privacyStatus: 'private', uploadStatus: 'processed', embeddable: true } }),
      video(ids[4], 'ABBA - Take A Chance On Me', { contentDetails: { duration: 'PT5M' } }),
      video(ids[5], 'ABBA - Fernando', { contentDetails: { duration: 'PT5M1S' } }),
      video(ids[6], 'ABBA - Mamma Mia Medley'),
      video(ids[7], 'ABBA - Waterloo, Mamma Mia, Dancing Queen & Fernando (live)'),
    ] })
    assert.equal(url, 'https://api.openai.com/v1/responses')
    const { input, tools } = JSON.parse(options.body)
    assert.equal(tools, undefined)
    assert.deepEqual(JSON.parse(input).candidates.map(candidate => candidate.title), [
      'ABBA - Dancing Queen (Official Music Video)', 'ABBA - Take A Chance On Me',
    ])
    return Response.json({ status: 'completed', output: [{ type: 'message', content: [{ type: 'output_text', text: JSON.stringify({ songs: [
      { index: 9, title: 'Fake', artist: 'ABBA' }, { index: 1, title: 'Made up', artist: 'ABBA' },
      { index: 0, title: 'Dancing Queen', artist: 'ABBA' }, { index: 0, title: 'Dancing Queen', artist: 'ABBA' },
    ] }) }] }] })
  }
  assert.deepEqual(await discoverSongs('ABBA', { youtubeKey: 'youtube-test-key', apiKey: 'fixture', fetcher }), [
    { videoId: ids[0], title: 'Dancing Queen', artist: 'ABBA', durationSeconds: 222 },
  ])
  assert.deepEqual(await discoverSongs('ABBA', { youtubeKey: 'youtube-test-key', apiKey: 'fixture', maxVideoSeconds: 200, fetcher }), [])
})

test('queue proofs bind the approved video to the signing key and expiry', () => {
  const song = { videoId: 'abcdefghijk', title: 'Dancing Queen', artist: 'ABBA' }
  const proof = issueSongProof(song, 'secret', 0)
  assert.deepEqual(readSongProof(proof, song.videoId, 'secret', 1000), song)
  assert.equal(readSongProof(proof, 'bcdefghijkl', 'secret', 1000), null)
  assert.equal(readSongProof(proof, song.videoId, 'wrong', 1000), null)
  assert.equal(readSongProof(proof, song.videoId, 'secret', 900000), null)
})

test('search allowance resets at Pacific midnight rather than UTC midnight', async () => {
  let row
  const table = {
    async getEntity() { if (row) return row; throw Object.assign(new Error('not found'), { statusCode: 404 }) },
    async createEntity(entity) { row = { ...entity, etag: 'first' } },
    async updateEntity(entity, mode, options) { assert.equal(options.etag, row.etag); row = entity },
  }
  assert.equal(await reserveSearch(table, 1, new Date('2026-12-07T23:59:59Z')), true)
  assert.equal(await reserveSearch(table, 1, new Date('2026-12-08T07:59:59Z')), false)
  assert.equal(await reserveSearch(table, 1, new Date('2026-12-08T08:00:00Z')), true)
})
