import type { KaraokeAction, KaraokeState, LeaderboardEntry, QueueEntry, Song } from './types'
import { nowIso, uuid } from './util'
import { QUEUE_COOLDOWN_MS, REACTIONS } from './types'
import { readBurst, tapBurst } from './reactionBurst'

export const STORAGE_KEY = 'karaoke.state.v1'

export function createDefaultState(): KaraokeState {
  return {
    catalog: [],
    queue: [],
    nowPlayingEntryId: null,
    isPlaying: false,
    score: 0,
    leaderboard: [],
    recentReactions: [],
    themeId: 'partytime',
  }
}

export function normalizeScores(state: KaraokeState): KaraokeState {
  return {
    ...state,
    score: Math.max(0, state.score),
    leaderboard: state.leaderboard.map(entry => entry.score < 0 ? { ...entry, score: 0 } : entry),
  }
}

export function loadState(): KaraokeState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return createDefaultState()
    const parsed = JSON.parse(raw) as KaraokeState

    if (!Array.isArray(parsed.queue) || !Array.isArray(parsed.leaderboard)) {
      return createDefaultState()
    }

    const themeId = typeof parsed.themeId === 'string' && parsed.themeId !== 'default' ? parsed.themeId : 'partytime'

    return normalizeScores({ ...parsed, catalog: [], recentReactions: parsed.recentReactions ?? [], themeId })
  } catch {
    return createDefaultState()
  }
}

export function saveState(state: KaraokeState) {
  const { catalog: _catalog, ...party } = state
  localStorage.setItem(STORAGE_KEY, JSON.stringify(party))
}

function leaderboardHighScore(leaderboard: LeaderboardEntry[]): number {
  return leaderboard.length ? Math.max(...leaderboard.map((e) => e.score)) : 0
}

export function getQueueSong(state: KaraokeState, entry: QueueEntry) {
  return entry.song ?? state.catalog.find(song => song.id === entry.songId)
}

export function reduce(state: KaraokeState, action: KaraokeAction, catalogSong?: Song, now = Date.now()): KaraokeState {
  switch (action.type) {
    case 'queue.enqueue': {
      const song = catalogSong ?? state.catalog.find(song => song.id === action.songId)
      if (!song) return state
      const cutoff = Date.now() - QUEUE_COOLDOWN_MS
      if (state.queue.some((entry) => entry.songId === action.songId && entry.singerDeviceId === action.deviceId && Date.parse(entry.createdAt) > cutoff)) return state
      const entry = {
        id: uuid(),
        songId: action.songId,
        song,
        singerName: action.singerName.trim().slice(0, 80) || 'Unknown',
        singerDeviceId: action.deviceId,
        status: 'queued' as const,
        createdAt: nowIso(),
      }
      return { ...state, queue: [...state.queue, entry] }
    }

    case 'queue.move': {
      const index = state.queue.findIndex((q) => q.id === action.entryId)
      if (index === -1) return state

      const nextIndex = action.direction === 'up' ? index - 1 : index + 1
      if (nextIndex < 0 || nextIndex >= state.queue.length) return state

      const next = [...state.queue]
      const [item] = next.splice(index, 1)
      next.splice(nextIndex, 0, item)
      return { ...state, queue: next }
    }

    case 'queue.remove': {
      const nextQueue = state.queue.filter((q) => q.id !== action.entryId)
      const nowPlayingEntryId = state.nowPlayingEntryId === action.entryId ? null : state.nowPlayingEntryId
      const isPlaying = nowPlayingEntryId ? state.isPlaying : false
      return { ...state, queue: nextQueue, nowPlayingEntryId, isPlaying, score: nowPlayingEntryId ? state.score : 0 }
    }

    case 'queue.removeOwn': {
      const entry = state.queue.find(item => item.id === action.entryId)
      if (!entry || !action.deviceId || entry.singerDeviceId !== action.deviceId || entry.status !== 'queued' || state.nowPlayingEntryId === entry.id) return state
      return { ...state, queue: state.queue.filter(item => item !== entry) }
    }

    case 'queue.skip': {
      const nextQueue = state.queue.map((q) => (q.id === action.entryId ? { ...q, status: 'skipped' as const, readyToken: undefined } : q))
      return { ...state, queue: nextQueue }
    }

    case 'queue.ready': {
      const entry = state.queue.find((item) => item.id === action.entryId && item.status === 'queued' && item.singerDeviceId)
      if (!entry || Boolean(entry.readyToken) === action.ready) return state
      const readyToken = action.ready ? uuid() : undefined
      return { ...state, queue: state.queue.map((item) => item === entry ? { ...item, readyToken } : item) }
    }

    case 'queue.dismissReady': {
      const entry = state.queue.find((item) => item.id === action.entryId && item.singerDeviceId === action.deviceId && item.readyToken === action.readyToken)
      if (!entry) return state
      return { ...state, queue: state.queue.map((item) => item === entry ? { ...item, readyToken: undefined } : item) }
    }

    case 'playback.startNext': {
      if (state.isPlaying) return state
      const current = state.queue.find((q) => q.status === 'queued')
      if (!current) return state

      const nextQueue = state.queue.map((q) => {
        if (q.id === current.id) return { ...q, status: 'playing' as const, readyToken: undefined }
        if (q.status === 'playing') return { ...q, status: 'done' as const }
        return q
      })

      return {
        ...state,
        queue: nextQueue,
        nowPlayingEntryId: current.id,
        isPlaying: true,
        score: 0,
        recentReactions: [],
      }
    }

    case 'playback.ended':
    case 'playback.stop': {
      if (action.type === 'playback.ended' && action.entryId !== state.nowPlayingEntryId) return state
      if (!state.nowPlayingEntryId) {
        return state
      }

      const nowPlaying = state.queue.find((q) => q.id === state.nowPlayingEntryId)
      const song = nowPlaying ? getQueueSong(state, nowPlaying) : undefined

      const performance: LeaderboardEntry | null =
        nowPlaying && song
          ? {
              id: uuid(),
              singerName: nowPlaying.singerName,
              songTitle: `${song.artist} — ${song.title}`,
              score: state.score,
              finishedAt: nowIso(),
            }
          : null

      const nextLeaderboard = performance ? [...state.leaderboard, performance] : state.leaderboard

      const nextQueue = state.queue.map((q) => (q.id === state.nowPlayingEntryId ? { ...q, status: 'done' as const } : q))

      return {
        ...state,
        queue: nextQueue,
        isPlaying: false,
        nowPlayingEntryId: null,
        score: 0,
        recentReactions: [],
        leaderboard: nextLeaderboard.sort((a, b) => b.score - a.score).slice(0, 20),
      }
    }

    case 'reaction.send': {
      if (!state.isPlaying || state.nowPlayingEntryId !== action.entryId) return state

      const reaction = REACTIONS.find((r) => r.key === action.emoji)
      if (!reaction || !action.deviceId) return state
      const activeBursts = state.reactionBursts ?? {}
      const previous = Object.hasOwn(activeBursts, action.deviceId) ? activeBursts[action.deviceId] : undefined
      const next = tapBurst(previous, now)
      if (!next) return state
      const reactionBursts = Object.fromEntries(Object.entries(activeBursts).filter(([, buffer]) => readBurst(buffer, now).charge > 0))

      const reactionEvent = { id: uuid(), emoji: action.emoji, at: new Date(now).toISOString() }
      return {
        ...state,
        reactionBursts: { ...reactionBursts, [action.deviceId]: next },
        score: Math.max(0, state.score + reaction.weight),
        recentReactions: [...state.recentReactions.slice(-63), reactionEvent],
      }
    }

    case 'party.reset': {
      return { ...createDefaultState(), catalog: state.catalog }
    }

    case 'theme.set': {
      return { ...state, themeId: action.themeId }
    }

    default:
      return state
  }
}

export function getNowPlaying(state: KaraokeState) {
  const entry = state.nowPlayingEntryId ? state.queue.find((q) => q.id === state.nowPlayingEntryId) : undefined
  const song = entry ? getQueueSong(state, entry) : undefined

  return { entry: entry ?? null, song: song ?? null }
}

export function getHighScore(state: KaraokeState): number {
  return Math.max(leaderboardHighScore(state.leaderboard), 0)
}
