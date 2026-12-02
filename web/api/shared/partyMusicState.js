'use strict'

const { MODES, isPartyMode } = require('./partyModes')

// Separate from the existing karaoke queue and scoring state.
// Pure transitions can be tested without touching production Azure tables.
function createPartyMusicState() {
  return { mode: MODES.KARAOKE, playlistId: null, queue: [], nowPlayingId: null, spotifyTakeover: false }
}

function normalizePartyMusicState(value) {
  const defaults = createPartyMusicState()
  if (!value || typeof value !== 'object') return defaults
  return {
    mode: isPartyMode(value.mode) ? value.mode : defaults.mode,
    playlistId: typeof value.playlistId === 'string' && value.playlistId.trim() ? value.playlistId : null,
    queue: Array.isArray(value.queue) ? value.queue.filter(entry => entry && typeof entry.id === 'string' && typeof entry.videoId === 'string') : [],
    nowPlayingId: typeof value.nowPlayingId === 'string' ? value.nowPlayingId : null,
    spotifyTakeover: value.spotifyTakeover === true,
  }
}

function changeMode(state, mode) {
  if (!isPartyMode(mode) || state.mode === mode) return state
  return { ...state, mode }
}

function selectPlaylist(state, playlistId) {
  if (typeof playlistId !== 'string' || !playlistId.trim() || state.playlistId === playlistId) return state
  // Switching playlists clears the party queue, never the karaoke queue.
  return { ...state, playlistId, queue: [], nowPlayingId: null, spotifyTakeover: false }
}

function enqueuePartyVideo(state, entry) {
  if (!state.playlistId || !entry || typeof entry.id !== 'string' || !entry.id || typeof entry.videoId !== 'string' || !entry.videoId) return state
  if (state.queue.some(item => item.id === entry.id)) return state
  return { ...state, queue: [...state.queue, { id: entry.id, videoId: entry.videoId, requestedBy: typeof entry.requestedBy === 'string' ? entry.requestedBy : '' }] }
}

function startNextPartyVideo(state) {
  if (state.spotifyTakeover || state.nowPlayingId || state.mode === MODES.KARAOKE) return state
  const next = state.queue[0]
  return next ? { ...state, nowPlayingId: next.id } : state
}

function finishPartyVideo(state, entryId) {
  if (!state.nowPlayingId || state.nowPlayingId !== entryId) return state
  return { ...state, nowPlayingId: null, queue: state.queue.filter(item => item.id !== entryId) }
}

function startSpotifyTakeover(state) {
  if (state.mode === MODES.KARAOKE || state.spotifyTakeover) return state
  // Discard the interrupted video so resume starts with the next request.
  const queue = state.nowPlayingId ? state.queue.filter(item => item.id !== state.nowPlayingId) : state.queue
  return { ...state, queue, nowPlayingId: null, spotifyTakeover: true }
}

function resumeFromSpotify(state) {
  return state.spotifyTakeover ? { ...state, spotifyTakeover: false } : state
}

module.exports = { createPartyMusicState, normalizePartyMusicState, changeMode, selectPlaylist, enqueuePartyVideo, startNextPartyVideo, finishPartyVideo, startSpotifyTakeover, resumeFromSpotify }
