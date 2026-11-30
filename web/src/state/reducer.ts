import type { KaraokeAction, KaraokeState, LeaderboardEntry } from './types'
import { MOCK_CATALOG } from './mockCatalog'
import { nowIso, uuid } from './util'
import { REACTIONS } from './types'

export const STORAGE_KEY = 'karaoke.state.v1'

export function createDefaultState(): KaraokeState {
  return {
    catalog: MOCK_CATALOG,
    queue: [],
    nowPlayingEntryId: null,
    isPlaying: false,
    score: 0,
    leaderboard: [],
    lastReaction: null,
    themeId: 'partytime',
  }
}

export function loadState(): KaraokeState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return createDefaultState()
    const parsed = JSON.parse(raw) as KaraokeState

    if (!Array.isArray(parsed.catalog) || !Array.isArray(parsed.queue) || !Array.isArray(parsed.leaderboard)) {
      return createDefaultState()
    }

    const themeId = typeof parsed.themeId === 'string' && parsed.themeId !== 'default' ? parsed.themeId : 'partytime'

    return { ...parsed, lastReaction: parsed.lastReaction ?? null, themeId }
  } catch {
    return createDefaultState()
  }
}

export function saveState(state: KaraokeState) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state))
}

function leaderboardHighScore(leaderboard: LeaderboardEntry[]): number {
  return leaderboard.length ? Math.max(...leaderboard.map((e) => e.score)) : 0
}

export function reduce(state: KaraokeState, action: KaraokeAction): KaraokeState {
  switch (action.type) {
    case 'queue.enqueue': {
      const entry = {
        id: uuid(),
        songId: action.songId,
        singerName: action.singerName.trim() || 'Unknown',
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

    case 'queue.skip': {
      const nextQueue = state.queue.map((q) => (q.id === action.entryId ? { ...q, status: 'skipped' as const } : q))
      return { ...state, queue: nextQueue }
    }

    case 'playback.startNext': {
      const current = state.queue.find((q) => q.status === 'queued')
      if (!current) return state

      const nextQueue = state.queue.map((q) => {
        if (q.id === current.id) return { ...q, status: 'playing' as const }
        if (q.status === 'playing') return { ...q, status: 'done' as const }
        return q
      })

      return {
        ...state,
        queue: nextQueue,
        nowPlayingEntryId: current.id,
        isPlaying: true,
        score: 0,
        lastReaction: null,
      }
    }

    case 'playback.stop': {
      if (!state.nowPlayingEntryId) {
        return { ...state, isPlaying: false }
      }

      const nowPlaying = state.queue.find((q) => q.id === state.nowPlayingEntryId)
      const song = nowPlaying ? state.catalog.find((s) => s.id === nowPlaying.songId) : undefined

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
        lastReaction: null,
        leaderboard: nextLeaderboard.sort((a, b) => b.score - a.score).slice(0, 20),
      }
    }

    case 'reaction.send': {
      if (!state.isPlaying || !state.nowPlayingEntryId) return state

      const reaction = REACTIONS.find((r) => r.key === action.emoji)
      if (!reaction) return state

      return {
        ...state,
        score: state.score + reaction.weight,
        lastReaction: {
          id: uuid(),
          emoji: action.emoji,
          deviceId: action.deviceId,
          at: nowIso(),
        },
      }
    }

    case 'party.reset': {
      return createDefaultState()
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
  const song = entry ? state.catalog.find((s) => s.id === entry.songId) : undefined

  return { entry: entry ?? null, song: song ?? null }
}

export function getHighScore(state: KaraokeState): number {
  return Math.max(leaderboardHighScore(state.leaderboard), 0)
}
