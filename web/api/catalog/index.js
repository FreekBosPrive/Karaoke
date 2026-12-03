'use strict'
const { getCatalog, getOriginalRecordings, catalogVersion, addCatalogSong } = require('../shared/catalogTable')
const { partySongsVersion, addPartySong } = require('../shared/partyMusicTable')
const { isHost } = require('../party-music/index')
const validId = /^[A-Za-z0-9_-]{11}$/
function youtubeId(value) {
  if (typeof value !== 'string' || value.length > 500) return null
  try {
    const url = new URL(value)
    const host = url.hostname.toLowerCase()
    let id
    if (host === 'youtu.be' || host === 'www.youtu.be') id = url.pathname.slice(1)
    else if (['youtube.com', 'www.youtube.com', 'm.youtube.com', 'music.youtube.com'].includes(host)) {
      id = url.pathname === '/watch' ? url.searchParams.get('v') : /^\/(shorts|embed|live)\/([^/]+)$/.exec(url.pathname)?.[2]
    }
    return url.protocol === 'https:' && id && validId.test(id) ? id : null
  } catch { return null }
}
module.exports = async function (context, req) {
  const reply = (status, body) => { context.res = { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' }, body: JSON.stringify(body) } }
  try {
    if (req.method === 'POST') {
      if (!isHost(req)) return reply(403, { error: 'host_only' })
      const { url, title, artist, destination } = req.body || {}
      const videoId = youtubeId(url)
      if (!videoId || typeof title !== 'string' || !title.trim() || title.length > 200 ||
          typeof artist !== 'string' || !artist.trim() || artist.length > 200 ||
          !['karaoke', 'seventies'].includes(destination)) return reply(400, { error: 'invalid_video' })
      try {
        const version = destination === 'karaoke'
          ? await addCatalogSong(videoId, title.trim(), artist.trim())
          : await addPartySong(videoId, title.trim(), artist.trim())
        return reply(201, { videoId, version })
      } catch (error) {
        if (error?.statusCode === 409) return reply(409, { error: 'already_exists' })
        throw error
      }
    }
    if (req.method !== 'GET') return reply(405, { error: 'method_not_allowed' })
    if (req.query?.view === 'video') {
      if (!isHost(req)) return reply(403, { error: 'host_only' })
      const videoId = youtubeId(req.query?.url)
      if (!videoId) return reply(400, { error: 'invalid_video' })
      try {
        const response = await fetch('https://www.youtube.com/oembed?format=json&url=' +
          encodeURIComponent('https://www.youtube.com/watch?v=' + videoId), { signal: AbortSignal.timeout(3500) })
        if (!response.ok) return reply(200, { videoId })
        const data = await response.json()
        return reply(200, { videoId, title: data.title || '', artist: data.author_name || '' })
      } catch { return reply(200, { videoId }) }
    }
    if (req.query?.view === 'versions') return reply(200, { karaoke: await catalogVersion(), seventies: await partySongsVersion() })
    const songs = req.query?.view === 'originals' ? await getOriginalRecordings() : await getCatalog()
    return reply(200, { songs })
  } catch (error) {
    context.log.error(error)
    return reply(503, { error: 'catalog_unavailable' })
  }
}
