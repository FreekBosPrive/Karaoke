'use strict'

const { getPartyMusicTable, readPartyMusic, changePartyMusic, readPartySongs, findPartySong } = require('../shared/partyMusicTable')
const { randomUUID } = require('node:crypto')
const { curatedChoices, playlists, matchesPreference } = require('../shared/christmasAutoDj')
const { MODES, isPartyMode } = require('../shared/partyModes')
const {
  validKaraokeSchedule, resetPartyMusic, changeMode, setModeEnabled, selectPlaylist, startSpotifyTakeover, resumeFromSpotify, startNextPartyVideo,
  finishPartyVideo, advancePartyVideo, stopPartyVideo, enqueuePartyVideo, canRequestPartySongs, requestPartySong, setOverlay, startEncore,
  reorderPartyVideo, removePartyVideo, startPartyEntry, skipPartyVideo, canAutoQueuePartyVideo, autoQueuePartyVideo, validPartyVideoLimit,
} = require('../shared/partyMusicState')
const { getPresenceTable } = require('../shared/presenceTable')
const { isViewer, readParty } = require('../shared/partyTable')
const { afterPartyResults } = require('../shared/afterPartyResults')
const { searchQuery, searchPartySongs, readSongProof } = require('../shared/partySongSearch')

let deployedRelease
try { deployedRelease = require('../generated/release.json').release } catch (error) {
  if (error.code !== 'MODULE_NOT_FOUND') throw error
}

const validId = value => typeof value === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(value)
const validRelease = value => typeof value === 'string' && /^[a-f0-9]{40}$/.test(value)
const guestOpen = state => state.mode === MODES.PRE_PARTY || state.mode === MODES.AFTER_PARTY
const publicState = state => ({ ...state, queue: state.queue.map(({ id, videoId }) => ({ id, videoId })) })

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
    case 'party.reset':
      return state => resetPartyMusic(state)
    case 'schedule.set':
      return action.schedule === null || validKaraokeSchedule(action.schedule)
        ? state => ({ ...state, schedule: action.schedule && { startsAt: action.schedule.startsAt, endsAt: action.schedule.endsAt } }) : null
    case 'mode.set':
      return isPartyMode(action.mode) ? state => changeMode(state, action.mode) : null
    case 'mode.setEnabled':
      return (action.mode === MODES.PRE_PARTY || action.mode === MODES.AFTER_PARTY) && typeof action.enabled === 'boolean'
        ? state => setModeEnabled(state, action.mode, action.enabled) : null
    case 'playlist.select':
      return typeof action.playlistId === 'string' && action.playlistId.trim() && action.playlistId.length <= 100
        ? state => selectPlaylist(state, action.playlistId) : null
    case 'search.setMaxVideoSeconds':
      return validPartyVideoLimit(action.seconds)
        ? state => state.maxOnlineVideoSeconds === action.seconds ? state : { ...state, maxOnlineVideoSeconds: action.seconds } : null
    case 'queue.enqueue':
      return typeof action.entryId === 'string' && /^[a-zA-Z0-9_-]{1,100}$/.test(action.entryId) &&
        typeof action.videoId === 'string' && /^[a-zA-Z0-9_-]{11}$/.test(action.videoId) &&
        (action.requestedBy === undefined || (typeof action.requestedBy === 'string' && action.requestedBy.length <= 80))
        ? state => enqueuePartyVideo(state, { id: action.entryId, videoId: action.videoId, requestedBy: action.requestedBy || '' }) : null
    case 'playback.startNext':
      return state => startNextPartyVideo(state)
    case 'queue.reorder':
      return validId(action.entryId) && validId(action.targetEntryId) ? state => reorderPartyVideo(state, action.entryId, action.targetEntryId) : null
    case 'queue.remove':
      return validId(action.entryId) ? state => removePartyVideo(state, action.entryId) : null
    case 'playback.startEntry':
      return validId(action.entryId) ? state => startPartyEntry(state, action.entryId) : null
    case 'playback.skip':
      return validId(action.playbackId) ? state => skipPartyVideo(state, action.playbackId) : null
    case 'playback.stop':
      return state => stopPartyVideo(state)
    case 'playback.advance':
      return validId(action.viewerId) && validId(action.playbackId) ? state => advancePartyVideo(state, action.playbackId) : null
    case 'playback.finished':
      return typeof action.entryId === 'string' && /^[a-zA-Z0-9_-]{1,100}$/.test(action.entryId)
        ? state => finishPartyVideo(state, action.entryId) : null
    case 'spotify.start':
      return state => startSpotifyTakeover(state)
    case 'spotify.resume':
      return state => resumeFromSpotify(state)
    case 'overlay.show':
      return ['leaderboard', 'fullscreen', 'hide'].includes(action.kind) ? state => setOverlay(state, action.kind) : null
    case 'overlay.interval':
      return Number.isInteger(action.seconds) && action.seconds >= 15 && action.seconds <= 600
        ? state => ({ ...state, overlayInterval: action.seconds }) : null
    default:
      return null
  }
}

async function chooseAutoDjSong(mode, state, table, listSongs, searchOnline) {
  const excluded = new Set([...(state.playedVideoIds || []), ...state.queue.map(entry => entry.videoId)])
  const catalog = state.playlistId === 'seventies' ? await listSongs(state.playlistId) : []
  const available = curatedChoices(mode, catalog, [...excluded])
  if (available.length) return available[Math.floor(Math.random() * available.length)]
  // Curated titles are independent of the legacy seventies partition.
  const preferences = [...(playlists[mode] || [])].sort(() => Math.random() - 0.5)
  for (const preference of preferences) {
    try {
      const result = await searchOnline(`${preference.artist} ${preference.title}`, table, state.maxOnlineVideoSeconds, { loadCatalog: async () => [] })
      const match = result.songs?.find(song => !excluded.has(song.videoId) && matchesPreference(song, preference))
      if (match) return match
    } catch { /* Try another curated title when a provider is unavailable. */ }
  }
  return null
}

async function handlePartyMusic(context, req, {
  getTable = getPartyMusicTable,
  listSongs = readPartySongs,
  lookupSong = findPartySong,
  searchOnline = searchPartySongs,
  verifySong = (proof, id) => readSongProof(proof, id, process.env.KARAOKE_PARTY_SEARCH_SIGNING_KEY),
  ownsStage = async viewerId => isViewer(await getPresenceTable(), viewerId),
  readKaraoke = async () => (await readParty(await getPresenceTable())).state,
  release = deployedRelease,
} = {}) {
  const reply = (status, body) => {
    context.res = {
      status,
      headers: { 'cache-control': 'no-store', 'content-type': 'application/json' },
      body: JSON.stringify(body),
    }
  }
  const releaseStatus = async () => {
    if (!validRelease(release)) return {}
    const installed = req.query?.release
    if (!validRelease(installed) || installed === release) return { release }
    try { return { release, refreshReady: (await readKaraoke()).isPlaying === false } }
    catch { return { release, refreshReady: false } }
  }

  try {
    if (req.method === 'GET') {
      if (req.query?.view === 'songs') {
        if (!isHost(req)) { reply(403, { error: 'host_only' }); return }
        reply(200, { songs: await listSongs(req.query.playlist) })
        return
      }
      const table = await getTable()
      const { state, revision } = await readPartyMusic(table)
      if (req.query?.view === 'guest-search' || req.query?.view === 'host-search') {
        const query = searchQuery(req.query.q)
        if (!query) { reply(400, { error: 'invalid_search' }); return }
        if (req.query?.view === 'host-search' ? !isHost(req) : !guestOpen(state)) { reply(409, { error: 'requests_closed' }); return }
        try { reply(200, await searchOnline(query, table, state.maxOnlineVideoSeconds, {
          continuation: req.query?.next, loadCatalog: () => listSongs(state.playlistId),
        })) }
        catch (error) {
          context.log?.warn?.(`Online party search unavailable: ${error.name}`)
          reply(200, { available: false, songs: [] })
        }
        return
      }
      if (req.query?.view === 'results') {
        const viewerId = req.headers['x-karaoke-viewer']
        if (!validId(viewerId) || !await ownsStage(viewerId)) { reply(403, { error: 'stage_only' }); return }
        if (state.mode !== MODES.AFTER_PARTY || state.afterPartyId !== req.query.session) { reply(409, { error: 'after_party_inactive' }); return }
        const { performances, standings, facts } = afterPartyResults(await readKaraoke())
        reply(200, { performances, standings, facts })
        return
      }
      if (req.query?.view === 'encores') {
        if (!isHost(req)) { reply(403, { error: 'host_only' }); return }
        const encore = state.mode === MODES.AFTER_PARTY ? afterPartyResults(await readKaraoke()).encore : []
        reply(200, { encore })
        return
      }
      if (req.query?.view === 'guest') {
        const open = guestOpen(state)
        reply(200, { open, songs: open ? await listSongs(state.playlistId) : [], queuedVideoIds: open ? state.queue.map(entry => entry.videoId) : [] })
        return
      }
      if (req.query?.view === 'guest-status') {
        const open = guestOpen(state)
        const nowPlayingVideoId = open ? state.queue.find(entry => entry.id === state.nowPlayingId)?.videoId ?? null : null
        const queuedSongs = open ? state.queue.filter(entry => entry.song).map(entry => entry.song) : []
        reply(200, { mode: state.mode, ...(state.schedule ? { schedule: state.schedule } : {}), open, queuedVideoIds: open ? state.queue.map(entry => entry.videoId) : [], nowPlayingVideoId, queuedSongs, ...await releaseStatus() })
        return
      }
      const host = isHost(req)
      reply(200, { state: host ? state : publicState(state), revision, ...(host ? await releaseStatus() : {}) })
      return
    }
    if (req.method !== 'POST') { reply(405, { error: 'method_not_allowed' }); return }
    if (req.body?.type === 'queue.hostRequest') {
      if (!isHost(req)) { reply(403, { error: 'host_only' }); return }
      const { videoId, proof } = req.body
      const song = verifySong(proof, videoId)
      if (!song || !validPartyVideoLimit(song.durationSeconds)) { reply(400, { error: 'invalid_song' }); return }
      const table = await getTable()
      const result = await changePartyMusic(table, state => state.mode === MODES.KARAOKE || song.durationSeconds > state.maxOnlineVideoSeconds ? state :
        enqueuePartyVideo(state, { id: randomUUID(), videoId, requestedBy: 'Host', song }))
      if (!result) { reply(503, { error: 'party_music_busy' }); return }
      reply(result.changed ? 200 : 409, { queued: result.changed })
      return
    }
    if (req.body?.type === 'queue.request') {
      const { videoId, deviceId, requestedBy, proof } = req.body
      if (!validId(deviceId) || typeof videoId !== 'string' || !/^[a-zA-Z0-9_-]{11}$/.test(videoId) ||
          typeof requestedBy !== 'string' || !requestedBy.trim() || requestedBy.length > 80) { reply(400, { error: 'invalid_request' }); return }
      const table = await getTable()
      const { state } = await readPartyMusic(table)
      if (!guestOpen(state)) { reply(409, { error: 'song_not_available' }); return }
      const onlineSong = verifySong(proof, videoId)
      const fits = current => validPartyVideoLimit(onlineSong?.durationSeconds) && onlineSong.durationSeconds <= current.maxOnlineVideoSeconds
      if (onlineSong ? !fits(state) : !await lookupSong(state.playlistId, videoId)) { reply(409, { error: 'song_not_available' }); return }
      const result = await changePartyMusic(table, current => onlineSong && !fits(current) ? current
        : requestPartySong(current, state.playlistId, videoId, deviceId, requestedBy.trim(), onlineSong))
      if (!result) { reply(503, { error: 'party_music_busy' }); return }
      if (!result.changed) { reply(409, { error: 'request_not_accepted' }); return }
      reply(200, { queued: true })
      return
    }
    if (req.body?.type === 'queue.autoFill') {
      const { playbackId, viewerId, remainingSeconds } = req.body
      if (!validId(playbackId) || !validId(viewerId) || !Number.isFinite(remainingSeconds) || remainingSeconds <= 0 || remainingSeconds > 30) {
        reply(400, { error: 'invalid_action' }); return
      }
      if (!await ownsStage(viewerId)) { reply(403, { error: 'stage_only' }); return }
      const table = await getTable()
      const current = await readPartyMusic(table)
      const { state, revision } = current
      const { playlistId } = state
      if (!canAutoQueuePartyVideo(state, playbackId, playlistId)) {
        reply(200, { state: publicState(state), revision, changed: false }); return
      }
      const song = await chooseAutoDjSong(state.mode, state, table, listSongs, searchOnline)
      if (!song || (await readKaraoke()).isPlaying) {
        reply(200, { state: publicState(state), revision, changed: false }); return
      }
      const result = await changePartyMusic(table, latest => autoQueuePartyVideo(latest, playbackId, playlistId, song.videoId, song))
      if (!result) { reply(503, { error: 'party_music_busy' }); return }
      reply(200, { state: publicState(result.state), revision: result.revision, changed: result.changed })
      return
    }
    const advance = req.body?.type === 'playback.advance'
    if (!advance && !isHost(req)) { reply(403, { error: 'host_only' }); return }
    let apply = transition(req.body)
    if (req.body?.type === 'encore.start' && validId(req.body.performanceId)) {
      const karaoke = await readKaraoke()
      const performance = !karaoke.isPlaying && afterPartyResults(karaoke).encore.find(entry => entry.id === req.body.performanceId)
      if (!performance) { reply(409, { error: 'encore_not_available' }); return }
      apply = state => startEncore(state, performance)
    }
    if (!apply) { reply(400, { error: 'invalid_action' }); return }
    if (advance && !await ownsStage(req.body.viewerId)) { reply(403, { error: 'stage_only' }); return }
    const table = await getTable()
    if (['playback.startNext', 'playback.skip'].includes(req.body.type)) {
      const { state } = await readPartyMusic(table)
      if (req.body.type === 'playback.startNext' && state.mode === MODES.AFTER_PARTY && state.afterPartyNeedsOpening && !state.playbackId && !state.encore && !state.spotifyTakeover) {
        if ((await readKaraoke()).isPlaying) { reply(409, { error: 'karaoke_still_playing' }); return }
        const song = state.playlistId && await chooseAutoDjSong(MODES.AFTER_PARTY, state, table, listSongs, searchOnline)
        if (!song) { reply(409, { error: 'after_party_opener_unavailable' }); return }
        if ((await readKaraoke()).isPlaying) { reply(409, { error: 'karaoke_still_playing' }); return }
        const session = state.afterPartyId
        const entry = { id: randomUUID(), videoId: song.videoId, requestedBy: 'Auto DJ', song }
        const result = await changePartyMusic(table, latest => {
          if (latest.mode !== MODES.AFTER_PARTY || latest.afterPartyId !== session || !latest.afterPartyNeedsOpening || latest.playbackId || latest.encore || latest.spotifyTakeover ||
              latest.playlistId !== state.playlistId || latest.queue.some(item => item.videoId === song.videoId) || latest.playedVideoIds.includes(song.videoId)) return latest
          return startNextPartyVideo({ ...latest, queue: [entry, ...latest.queue] })
        })
        if (!result) { reply(503, { error: 'party_music_busy' }); return }
        reply(200, { state: result.state, revision: result.revision, changed: result.changed })
        return
      }
      const { playlistId, mode } = state
      const playbackId = req.body.playbackId ?? null
      const needsAutoDJ = latest => latest.mode === mode && guestOpen(latest) &&
        !latest.spotifyTakeover && (latest.encore?.playbackId ?? latest.playbackId) === playbackId &&
        latest.queue.every(entry => entry.id === latest.nowPlayingId)
      if (needsAutoDJ(state) && !(await readKaraoke()).isPlaying) {
        const song = await chooseAutoDjSong(state.mode, state, table, listSongs, searchOnline)
        if (song) {
          const play = apply
          const entry = { id: randomUUID(), videoId: song.videoId, requestedBy: 'Auto DJ', song }
          apply = latest => play(needsAutoDJ(latest) ? enqueuePartyVideo(latest, entry) : latest)
        }
      }
    }
    const result = await changePartyMusic(table, apply)
    if (!result) { reply(503, { error: 'party_music_busy' }); return }
    reply(200, { state: advance ? publicState(result.state) : result.state, revision: result.revision, changed: result.changed })
  } catch (error) {
    context.log.error(error)
    reply(500, { error: 'party_music_unavailable' })
  }
}

module.exports = (context, req) => handlePartyMusic(context, req)
module.exports.handlePartyMusic = handlePartyMusic
module.exports.isHost = isHost
module.exports.transition = transition
module.exports.chooseAutoDjSong = chooseAutoDjSong
