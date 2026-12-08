'use strict'

const { MODES, isPartyMode } = require('./partyModes')
const { randomUUID } = require('node:crypto')
const DEFAULT_PARTY_VIDEO_SECONDS = 300
const validPartyVideoLimit = seconds => Number.isInteger(seconds) && seconds >= 61 && seconds <= 3600

// Separate from the existing karaoke queue and scoring state.
// Pure transitions can be tested without touching production Azure tables.
function createPartyMusicState() {
  return { mode: MODES.KARAOKE, enabledModes: { [MODES.PRE_PARTY]: false, [MODES.AFTER_PARTY]: false }, playlistId: null, preferredVideoIds: { 'pre-party': [], 'after-party': [] }, playedVideoIds: [], queue: [], nowPlayingId: null, playbackId: null, spotifyTakeover: false, maxOnlineVideoSeconds: DEFAULT_PARTY_VIDEO_SECONDS }
}

function resetPartyMusic(state) {
  return { ...createPartyMusicState(), enabledModes: { ...state.enabledModes }, playlistId: state.playlistId, preferredVideoIds: state.preferredVideoIds || [],
    maxOnlineVideoSeconds: state.maxOnlineVideoSeconds ?? DEFAULT_PARTY_VIDEO_SECONDS,
    ...(Number.isInteger(state.overlayInterval) ? { overlayInterval: state.overlayInterval } : {}) }
}

function validKaraokeSchedule(value) {
  return Number.isSafeInteger(value?.startsAt) && Number.isSafeInteger(value?.endsAt) &&
    value.startsAt > 0 && value.endsAt <= 8_640_000_000_000_000 && value.startsAt < value.endsAt
}

function scheduledPartyMusic(state, now = Date.now()) {
  return state.schedule && now >= state.schedule.startsAt && state.mode === MODES.PRE_PARTY
    ? changeMode(state, MODES.KARAOKE) : state
}

function karaokeActionError(state, startsPlayback, now = Date.now()) {
  if (state.mode === MODES.AFTER_PARTY || (state.schedule && now >= state.schedule.endsAt)) return 'karaoke_closed'
  if (startsPlayback && (state.mode !== MODES.KARAOKE || (state.schedule && now < state.schedule.startsAt))) return 'karaoke_not_started'
  return null
}

function normalizePartyMusicState(value) {
  const defaults = createPartyMusicState()
  if (!value || typeof value !== 'object') return defaults
  const enabledModes = {
    [MODES.PRE_PARTY]: value.enabledModes?.[MODES.PRE_PARTY] === true,
    [MODES.AFTER_PARTY]: value.enabledModes?.[MODES.AFTER_PARTY] === true,
  }
  const mode = enabledModes[value.mode] === true ? value.mode : MODES.KARAOKE
  const playbackId = mode !== MODES.KARAOKE && typeof value.nowPlayingId === 'string' && typeof value.playbackId === 'string' ? value.playbackId : null
  return {
    mode,
    enabledModes,
    ...(validKaraokeSchedule(value.schedule) ? { schedule: value.schedule } : {}),
    maxOnlineVideoSeconds: validPartyVideoLimit(value.maxOnlineVideoSeconds) ? value.maxOnlineVideoSeconds : DEFAULT_PARTY_VIDEO_SECONDS,
    preferredVideoIds: Object.fromEntries([MODES.PRE_PARTY, MODES.AFTER_PARTY].map(mode => [mode, Array.isArray(value.preferredVideoIds?.[mode]) ? [...new Set(value.preferredVideoIds[mode].filter(id => typeof id === 'string' && /^[a-zA-Z0-9_-]{11}$/.test(id)))].slice(0, 500) : []])),
    playedVideoIds: Array.isArray(value.playedVideoIds) ? [...new Set(value.playedVideoIds.filter(id => typeof id === 'string' && /^[a-zA-Z0-9_-]{11}$/.test(id)))].slice(-1000) : [],
    playlistId: typeof value.playlistId === 'string' && value.playlistId.trim() ? value.playlistId : null,
    queue: Array.isArray(value.queue) ? value.queue.filter(entry => entry && typeof entry.id === 'string' && typeof entry.videoId === 'string') : [],
    nowPlayingId: playbackId ? value.nowPlayingId : null,
    playbackId,
    ...(playbackId && value.autoQueuedFor === playbackId ? { autoQueuedFor: playbackId } : {}),
    ...(playbackId && typeof value.crossfadeFromId === 'string' ? { crossfadeFromId: value.crossfadeFromId } : {}),
    spotifyTakeover: mode !== MODES.KARAOKE && value.spotifyTakeover === true,
    ...(Number.isInteger(value.overlayInterval) ? { overlayInterval: value.overlayInterval } : {}),
    ...(mode === MODES.AFTER_PARTY ? { afterPartyId: value.afterPartyId || 'legacy', overlay: value.overlay || null, encore: value.encore || null } : {}),
  }
}

function changeMode(state, mode) {
  if (!isPartyMode(mode) || state.mode === mode) return state
  if (mode !== MODES.KARAOKE && state.enabledModes?.[mode] !== true) return state
  const preserveMusic = state.mode !== MODES.KARAOKE && mode !== MODES.KARAOKE
  return { ...state, mode, nowPlayingId: preserveMusic ? state.nowPlayingId : null, playbackId: preserveMusic ? state.playbackId : null,
    spotifyTakeover: preserveMusic && state.spotifyTakeover, encore: null, overlay: null, afterPartyId: mode === MODES.AFTER_PARTY ? randomUUID() : null }
}

function setOverlay(state, kind) {
  return state.mode === MODES.AFTER_PARTY ? { ...state, overlay: { kind, id: randomUUID() } } : state
}

function startEncore(state, performance) {
  if (state.mode !== MODES.AFTER_PARTY) return state
  const queue = state.nowPlayingId ? state.queue.filter(entry => entry.id !== state.nowPlayingId) : state.queue
  return { ...state, queue, nowPlayingId: null, playbackId: null, spotifyTakeover: false, encore: { ...performance, playbackId: randomUUID() } }
}

function setModeEnabled(state, mode, enabled) {
  if ((mode !== MODES.PRE_PARTY && mode !== MODES.AFTER_PARTY) || typeof enabled !== 'boolean') return state
  if (state.enabledModes[mode] === enabled) return state
  const next = { ...state, enabledModes: { ...state.enabledModes, [mode]: enabled } }
  return !enabled && next.mode === mode ? changeMode(next, MODES.KARAOKE) : next
}

function selectPlaylist(state, playlistId) {
  if (typeof playlistId !== 'string' || !playlistId.trim() || state.playlistId === playlistId) return state
  // Switching playlists clears the party queue, never the karaoke queue.
  return { ...state, playlistId, queue: [], nowPlayingId: null, playbackId: null, encore: null }
}

function enqueuePartyVideo(state, entry) {
  if (!state.playlistId || !entry || typeof entry.id !== 'string' || !entry.id || typeof entry.videoId !== 'string' || !entry.videoId) return state
  if (state.queue.length >= 100 || state.queue.some(item => item.id === entry.id || item.videoId === entry.videoId)) return state
  return { ...state, queue: [...state.queue, { id: entry.id, videoId: entry.videoId, requestedBy: typeof entry.requestedBy === 'string' ? entry.requestedBy : '' }] }
}

function canRequestPartySongs(state, playlistId) {
  return (state.mode === MODES.PRE_PARTY || state.mode === MODES.AFTER_PARTY) && Boolean(playlistId) && state.playlistId === playlistId
}

function requestPartySong(state, playlistId, videoId, deviceId, requestedBy, song) {
  if (!canRequestPartySongs(state, playlistId) || state.queue.length >= 100 ||
      state.queue.some(item => item.videoId === videoId) || state.queue.filter(item => item.deviceId === deviceId).length >= 2) return state
  return { ...state, queue: [...state.queue, { id: randomUUID(), videoId, deviceId, requestedBy, ...(song ? { song } : {}) }] }
}

function setPreferredVideos(state, mode, videoIds) {
  if (![MODES.PRE_PARTY, MODES.AFTER_PARTY].includes(mode) || !Array.isArray(videoIds) || videoIds.length > 500 || videoIds.some(id => typeof id !== 'string' || !/^[a-zA-Z0-9_-]{11}$/.test(id))) return state
  return { ...state, preferredVideoIds: { ...state.preferredVideoIds, [mode]: [...new Set(videoIds)] } }
}

function canAutoQueuePartyVideo(state, playbackId, playlistId) {
  return state.mode !== MODES.KARAOKE && !state.spotifyTakeover && !state.encore &&
    Boolean(playlistId) && state.playlistId === playlistId && state.playbackId === playbackId && state.autoQueuedFor !== playbackId &&
    state.queue.length === 1 && state.queue[0].id === state.nowPlayingId
}

function autoQueuePartyVideo(state, playbackId, playlistId, videoId) {
  if (!canAutoQueuePartyVideo(state, playbackId, playlistId)) return state
  if (!state.preferredVideoIds?.[state.mode]?.includes(videoId) || state.playedVideoIds?.includes(videoId)) return state
  const next = enqueuePartyVideo(state, { id: randomUUID(), videoId, requestedBy: 'Auto DJ' })
  return next === state ? state : { ...next, autoQueuedFor: playbackId }
}

function startNextPartyVideo(state) {
  if (state.encore || state.nowPlayingId || state.mode === MODES.KARAOKE) return state
  const next = state.queue[0]
  return next ? startPartyEntry(state, next.id) : state
}

function reorderPartyVideo(state, entryId, targetEntryId) {
  if (entryId === targetEntryId || entryId === state.nowPlayingId || targetEntryId === state.nowPlayingId) return state
  const from = state.queue.findIndex(entry => entry.id === entryId)
  const to = state.queue.findIndex(entry => entry.id === targetEntryId)
  if (from < 0 || to < 0) return state
  const queue = [...state.queue]
  const [entry] = queue.splice(from, 1)
  queue.splice(to, 0, entry)
  return { ...state, queue }
}

function removePartyVideo(state, entryId) {
  if (entryId === state.nowPlayingId || !state.queue.some(entry => entry.id === entryId)) return state
  return { ...state, queue: state.queue.filter(entry => entry.id !== entryId) }
}

function startPartyEntry(state, entryId) {
  if (state.mode === MODES.KARAOKE || entryId === state.nowPlayingId || !state.queue.some(entry => entry.id === entryId)) return state
  const selected = state.queue.find(entry => entry.id === entryId)
  return { ...state, playedVideoIds: [...new Set([...(state.playedVideoIds || []), selected.videoId])].slice(-1000), queue: state.nowPlayingId ? state.queue.filter(entry => entry.id !== state.nowPlayingId) : state.queue,
    nowPlayingId: entryId, playbackId: randomUUID(), crossfadeFromId: state.encore?.playbackId ?? state.playbackId ?? null,
    encore: null, spotifyTakeover: false }
}

function skipPartyVideo(state, playbackId) {
  if (playbackId !== (state.encore?.playbackId ?? state.playbackId)) return state
  const next = state.queue.find(entry => entry.id !== state.nowPlayingId)
  return next ? startPartyEntry(state, next.id) : state
}

function finishPartyVideo(state, entryId) {
  if (!state.nowPlayingId || state.nowPlayingId !== entryId) return state
  return { ...state, nowPlayingId: null, playbackId: null, queue: state.queue.filter(item => item.id !== entryId) }
}

function advancePartyVideo(state, playbackId) {
  if (playbackId && state.encore?.playbackId === playbackId) return startNextPartyVideo({ ...state, encore: null })
  if (!playbackId || state.playbackId !== playbackId) return state
  return startNextPartyVideo(finishPartyVideo(state, state.nowPlayingId))
}

function stopPartyVideo(state) {
  if (state.encore) return { ...state, encore: null }
  const current = state.queue.find(entry => entry.id === state.nowPlayingId)
  if (!state.nowPlayingId) return state
  return { ...state, queue: current ? [current, ...state.queue.filter(entry => entry.id !== current.id)] : state.queue,
    nowPlayingId: null, playbackId: null }
}

function startSpotifyTakeover(state) {
  if (state.mode === MODES.KARAOKE || state.spotifyTakeover) return state
  // Discard the interrupted video so resume starts with the next request.
  const queue = state.nowPlayingId ? state.queue.filter(item => item.id !== state.nowPlayingId) : state.queue
  return { ...state, queue, nowPlayingId: null, playbackId: null, encore: null, spotifyTakeover: true }
}

function resumeFromSpotify(state) {
  return state.spotifyTakeover ? startNextPartyVideo({ ...state, spotifyTakeover: false }) : state
}

module.exports = { validKaraokeSchedule, scheduledPartyMusic, karaokeActionError, resetPartyMusic, createPartyMusicState, normalizePartyMusicState, changeMode, setModeEnabled, selectPlaylist, enqueuePartyVideo, canRequestPartySongs, requestPartySong, autoQueuePartyVideo, canAutoQueuePartyVideo, reorderPartyVideo, removePartyVideo, startPartyEntry, skipPartyVideo, startNextPartyVideo, finishPartyVideo, advancePartyVideo, stopPartyVideo, startSpotifyTakeover, resumeFromSpotify, setOverlay, startEncore, setPreferredVideos }
module.exports.DEFAULT_PARTY_VIDEO_SECONDS = DEFAULT_PARTY_VIDEO_SECONDS
module.exports.validPartyVideoLimit = validPartyVideoLimit
