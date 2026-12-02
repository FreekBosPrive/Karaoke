'use strict'

const { getPartyMusicTable, readPartyMusic, changePartyMusic } = require('../shared/partyMusicTable')
const { isPartyMode } = require('../shared/partyModes')
const { changeMode, selectPlaylist, startSpotifyTakeover, resumeFromSpotify, startNextPartyVideo, finishPartyVideo, enqueuePartyVideo } = require('../shared/partyMusicState')

const hostEmail = (process.env.KARAOKE_HOST_EMAIL || 'freek@freekbos.de').toLowerCase()

function isHost(req) {
  try {
    const principal = JSON.parse(Buffer.from(req.headers['x-ms-client-principal'], 'base64').toString('utf8'))
    return principal.identityProvider === 'aad' && principal.userDetails?.toLowerCase() === hostEmail
  } catch {
    return false
  }
}

function transition(action) {
  if (!action || typeof action !== 'object') return null
  switch (action.type) {
    case 'mode.set':
      return isPartyMode(action.mode) ? state => changeMode(state, action.mode) : null
    case 'playlist.select':
      return typeof action.playlistId === 'string' && action.playlistId.trim() && action.playlistId.length <= 100
        ? state => selectPlaylist(state, action.playlistId) : null
    case 'queue.enqueue':
      return typeof action.entryId === 'string' && /^[a-zA-Z0-9_-]{1,100}$/.test(action.entryId) &&
        typeof action.videoId === 'string' && /^[a-zA-Z0-9_-]{11}$/.test(action.videoId) &&
        (action.requestedBy === undefined || (typeof action.requestedBy === 'string' && action.requestedBy.length <= 80))
        ? state => enqueuePartyVideo(state, { id: action.entryId, videoId: action.videoId, requestedBy: action.requestedBy || '' }) : null
    case 'playback.startNext':
      return state => startNextPartyVideo(state)
    case 'playback.finished':
      return typeof action.entryId === 'string' && /^[a-zA-Z0-9_-]{1,100}$/.test(action.entryId)
        ? state => finishPartyVideo(state, action.entryId) : null
    case 'spotify.start':
      return state => startSpotifyTakeover(state)
    case 'spotify.resume':
      return state => resumeFromSpotify(state)
    default:
      return null
  }
}

module.exports = async function (context, req) {
  const reply = (status, body) => {
    context.res = {
      status,
      headers: { 'cache-control': 'no-store', 'content-type': 'application/json' },
      body: JSON.stringify(body),
    }
  }

  try {
    if (req.method === 'GET') {
      const { state, revision } = await readPartyMusic(await getPartyMusicTable())
      reply(200, { state, revision })
      return
    }
    if (req.method !== 'POST') { reply(405, { error: 'method_not_allowed' }); return }
    if (!isHost(req)) { reply(403, { error: 'host_only' }); return }
    const apply = transition(req.body)
    if (!apply) { reply(400, { error: 'invalid_action' }); return }
    const result = await changePartyMusic(await getPartyMusicTable(), apply)
    if (!result) { reply(503, { error: 'party_music_busy' }); return }
    reply(200, { state: result.state, revision: result.revision, changed: result.changed })
  } catch (error) {
    context.log.error(error)
    reply(500, { error: 'party_music_unavailable' })
  }
}

module.exports.isHost = isHost
module.exports.transition = transition
