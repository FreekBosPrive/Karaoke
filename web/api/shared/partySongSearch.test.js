const assert = require('node:assert/strict')
const test = require('node:test')
const { discoverSongs, searchPartySongs, issueSongProof, readSongProof, reserveSearch } = require('./partySongSearch')
const classified = (songs, { intent = 'artist', refinedQuery = null, channelIndex = null } = {}) => Response.json({
  status: 'completed', output: [{ type: 'message', content: [{ type: 'output_text', text: JSON.stringify({ intent, refinedQuery, channelIndex, songs }) }] }],
})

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
    return classified([
      { index: 9, title: 'Fake', artist: 'ABBA' }, { index: 1, title: 'Made up', artist: 'ABBA' },
      { index: 0, title: 'Dancing Queen', artist: 'ABBA' }, { index: 0, title: 'Dancing Queen', artist: 'ABBA' },
    ], { intent: 'song' })
  }
  assert.deepEqual((await discoverSongs('ABBA', { youtubeKey: 'youtube-test-key', apiKey: 'fixture', fetcher })).songs, [
    { videoId: ids[0], title: 'Dancing Queen', artist: 'ABBA', durationSeconds: 222 },
  ])
  assert.deepEqual((await discoverSongs('ABBA', { youtubeKey: 'youtube-test-key', apiKey: 'fixture', maxVideoSeconds: 200, fetcher })).songs, [])
})

test('artist search returns more than eight verified tracks and still appends one deduplicated refinement', async () => {
  const channelId = `UC${'a'.repeat(22)}`
  const titles = { catalog0001: 'Africa', catalogAlt1: 'Africa', firstTrack1: 'Pamela', firstAlt001: 'Pamela', secondSong1: 'Georgy Porgy' }
  const extraIds = Array.from({ length: 23 }, (_, index) => `extraSong${String(index).padStart(2, '0')}`)
  for (const [index, id] of extraIds.entries()) titles[id] = `Example Song ${index + 1}`
  let searches = 0
  let row
  const table = {
    async getEntity() { if (row) return row; throw Object.assign(new Error('not found'), { statusCode: 404 }) },
    async createEntity(entity) { row = entity },
    async updateEntity(entity) { row = entity },
  }
  const options = { signingKey: 'search-test-key', youtubeKey: 'fixture', apiKey: 'fixture',
    loadCatalog: async () => [{ videoId: 'catalog0001', artist: 'Toto', title: 'Africa' }],
    fetcher: async (url, request) => {
      if (url.pathname?.endsWith('/search')) {
        searches++
        assert.equal(url.searchParams.get('channelId'), searches === 1 ? null : channelId)
        assert.equal(url.searchParams.get('q'), searches === 1 ? 'Toto' : null)
        const ids = searches === 1 ? ['catalogAlt1', 'firstTrack1', ...extraIds] : ['firstTrack1', 'firstAlt001', 'secondSong1']
        return Response.json({ items: ids.map(videoId => ({ id: { videoId } })) })
      }
      if (url.pathname?.endsWith('/videos')) return Response.json({ items: url.searchParams.get('id').split(',').map(id => ({
        id, snippet: { title: `Toto - ${titles[id]}`, channelId, channelTitle: 'TotoVEVO', categoryId: '10', liveBroadcastContent: 'none' },
        status: { privacyStatus: 'public', uploadStatus: 'processed', embeddable: true }, contentDetails: { duration: 'PT4M' },
      })) })
      const input = JSON.parse(JSON.parse(request.body).input)
      assert.equal(input.isFollowUp, searches === 2)
      assert.equal(input.knownArtist, true)
      return classified(input.candidates.map(({ index, title }) => ({ index, title: title.slice(7), artist: 'Toto' })), { refinedQuery: 'Toto Africa' })
    },
  }
  assert.deepEqual(await searchPartySongs('Toto Africa', table, 300, options), { available: true, songs: [] })
  assert.equal(searches, 0)
  const first = await searchPartySongs('Toto', table, 300, options)
  assert.deepEqual(first.songs.map(song => song.title), ['Pamela', ...extraIds.map(id => titles[id])])
  assert.equal(searches, 1)
  assert.equal(readSongProof(first.continuation, 'firstTrack1', options.signingKey), null)
  const next = { ...options, continuation: first.continuation }
  assert.equal((await searchPartySongs('Toto', table, 299, next)).available, false)
  assert.equal((await searchPartySongs('Another artist', table, 300, next)).available, false)
  const second = await searchPartySongs('Toto', table, 300, next)
  assert.deepEqual(second.songs.map(song => song.title), ['Georgy Porgy'])
  assert.equal(second.continuation, undefined)
  assert.equal(readSongProof(second.songs[0].proof, 'secondSong1', options.signingKey).durationSeconds, 240)
  await searchPartySongs('Toto', table, 300, next)
  assert.equal(searches, 2)
  assert.equal(row.used, 2)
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
