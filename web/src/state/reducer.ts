import type { HistoryEntry, KaraokeAction, KaraokeState, LeaderboardEntry, QueueEntry, Song } from './types'
import { battleQueueRows, finishBattle, handoffBattle, proposeBattle, respondToBattle, scoreBattle, startBattle } from './battle'
import { nowIso, uuid } from './util'
import { DEFAULT_AUDIO_LEVELS, maxFadeSeconds, QUEUE_COOLDOWN_MS, REACTIONS, validAudioLevels } from './types'
import { readBurst, tapBurst } from './reactionBurst'
import { getGuest } from './guests'
import type { BattleSinger } from './battle'

export const STORAGE_KEY = 'karaoke.state.v1'

function battleSinger(state: KaraokeState, entry: Pick<QueueEntry, 'id' | 'singerName'>, deviceId: string): BattleSinger {
  const guestId = getGuest(state.battleGuests?.[deviceId])?.id
  return {
    entryId: entry.id, deviceId, name: entry.singerName, fighter: state.battleFighters?.[deviceId] ?? 'male',
    ...(guestId ? { guestId } : {}),
  }
}

export function createDefaultState(): KaraokeState {
  return {
    catalog: [],
    queue: [],
    battles: [],
    battleFighters: {},
    history: [],
    nowPlayingEntryId: null,
    isPlaying: false,
    score: 0,
    leaderboard: [],
    leaderboardVisible: false,
    audioLevels: DEFAULT_AUDIO_LEVELS,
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

function historyDetails({ id, songId, song, singerName, singerDeviceId, createdAt }: QueueEntry): HistoryEntry {
  return { id, songId, song, singerName, singerDeviceId, createdAt }
}

export function restoreParty(state: KaraokeState): KaraokeState {
  const completed = state.queue.filter(entry => entry.status === 'done')
  return normalizeScores({
    ...state,
    leaderboardVisible: state.leaderboardVisible === true,
    audioLevels: validAudioLevels(state.audioLevels) ? { ...DEFAULT_AUDIO_LEVELS, ...state.audioLevels } : DEFAULT_AUDIO_LEVELS,
    queue: completed.length ? state.queue.filter(entry => entry.status !== 'done') : state.queue,
    history: [...(state.history ?? []), ...completed.reverse().map(historyDetails)],
  })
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

    return restoreParty({ ...parsed, catalog: [], recentReactions: parsed.recentReactions ?? [], themeId })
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

export function getQueueSong(state: KaraokeState, entry: Pick<QueueEntry, 'song' | 'songId'>) {
  return entry.song ?? state.catalog.find(song => song.id === entry.songId)
}

function finishPlayback(state: KaraokeState, now: number, stopped: boolean): KaraokeState {
  if (!state.nowPlayingEntryId) return state
  const entry = state.queue.find(item => item.id === state.nowPlayingEntryId)
  const song = entry && getQueueSong(state, entry)
  const finishedAt = new Date(now).toISOString()
  const battle = state.battles?.find(item => item.status === 'performing' && item.singers.some(singer => singer.entryId === entry?.id))
  const finishedBattle = battle && finishBattle(battle)
  const winner = finishedBattle?.winner === undefined ? undefined : finishedBattle.singers[finishedBattle.winner]
  const score = finishedBattle?.awardedPoints ?? state.score
  const performance: LeaderboardEntry | null = song && entry ? {
    id: entry.id, singerName: winner?.name ?? entry.singerName, songTitle: `${song.artist} — ${song.title}`, score, finishedAt,
  } : null

  return {
    ...state,
    battles: finishedBattle ? state.battles?.map(item => item.id === finishedBattle.id ? finishedBattle : item) : state.battles,
    queue: state.queue.filter(item => item !== entry),
    history: entry ? [{ ...historyDetails(entry), song, finishedAt, score, stopped,
      singerName: winner?.name ?? entry.singerName, singerDeviceId: winner?.deviceId ?? entry.singerDeviceId }, ...state.history] : state.history,
    nowPlayingEntryId: null,
    isPlaying: false,
    score: 0,
    recentReactions: [],
    leaderboard: performance ? [...state.leaderboard, performance].sort((a, b) => b.score - a.score).slice(0, 20) : state.leaderboard,
    lastPerformance: performance ?? state.lastPerformance,
  }
}

// Insert without moving existing requests or changing the Host's manual ordering.
// Prefer separating adjacent requests by the same device, then preserve arrival order.
export function fairQueueInsert(queue: QueueEntry[], entry: QueueEntry): QueueEntry[] {
  const waiting = queue.filter(item => item.status === 'queued')
  let lastOwn = -1
  waiting.forEach((item, index) => { if (item.singerDeviceId === entry.singerDeviceId) lastOwn = index })
  let bestIndex = waiting.length
  let bestPenalty = Infinity
  for (let index = Math.max(0, lastOwn + 1); index <= waiting.length; index++) {
    const before = waiting[index - 1]
    const after = waiting[index]
    const penalty = Number(before?.singerDeviceId === entry.singerDeviceId) +
      Number(after?.singerDeviceId === entry.singerDeviceId) -
      Number(before && after && before.singerDeviceId === after.singerDeviceId)
    if (penalty < bestPenalty || (penalty === bestPenalty && lastOwn >= 0 && index < bestIndex)) {
      bestPenalty = penalty
      bestIndex = index
    }
  }
  const result = [...queue]
  const target = waiting[bestIndex]
  result.splice(target ? result.indexOf(target) : result.length, 0, entry)
  return result
}

function cancelPendingBattles(state: KaraokeState, entryId: string) {
  const shouldCancel = (battle: NonNullable<KaraokeState['battles']>[number]) =>
    (battle.status === 'inviting' || battle.status === 'confirmed') && battle.singers.some(singer => singer.entryId === entryId)
  if (!state.battles?.some(shouldCancel)) return state.battles
  return state.battles.map(battle => shouldCancel(battle) ? { ...battle, status: 'declined' as const } : battle)
}

export function reduce(state: KaraokeState, action: KaraokeAction, catalogSong?: Song, now = Date.now()): KaraokeState {
  switch (action.type) {
    case 'battle.handoff': {
      const battle = state.battles?.find(item => item.id === action.battleId)
      if (!battle || !state.isPlaying || !state.nowPlayingEntryId ||
          !battle.singers.some(s => s.entryId === state.nowPlayingEntryId)) return state
      const next = handoffBattle(battle, action.singer)
      return next === battle ? state : { ...state, battles: state.battles!.map(item => item.id === battle.id ? next : item) }
    }
    case 'battle.setFighter': {
      if (!action.deviceId || (action.fighter !== 'male' && action.fighter !== 'female')) return state
      const guest = getGuest(action.guestId)
      const battleGuests = { ...state.battleGuests }
      if (guest) battleGuests[action.deviceId] = guest.id
      else delete battleGuests[action.deviceId]
      return { ...state, battleGuests, battleFighters: { ...state.battleFighters, [action.deviceId]: guest?.fighter ?? action.fighter } }
    }
    case 'battle.respond': {
      const battle = state.battles?.find(item => item.id === action.battleId)
      if (!battle) return state
      const next = respondToBattle(battle, action.deviceId, action.choice)
      return next === battle ? state : { ...state, battles: state.battles!.map(item => item.id === battle.id ? next : item) }
    }
    case 'battle.challenge': {
      if (!action.deviceId || !action.singerName.trim()) return state
      const target = state.queue.find(q => q.id === action.entryId && q.status === 'queued')
      if (!target || !target.singerDeviceId || target.singerDeviceId === action.deviceId) return state
      const battles = state.battles ?? []
      if (battles.some(b => b.status !== 'declined' && b.singers.some(s => s.entryId === target.id))) return state
      const challengerEntry = {
        id: uuid(), songId: target.songId, song: getQueueSong(state, target),
        singerName: action.singerName.trim().slice(0, 80), singerDeviceId: action.deviceId,
        status: 'queued' as const, createdAt: nowIso(),
      }
      const battle = proposeBattle(uuid(), target.songId,
        battleSinger(state, target, target.singerDeviceId), battleSinger(state, challengerEntry, action.deviceId))
      if (!battle) return state
      return { ...state, queue: fairQueueInsert(state.queue, challengerEntry), battles: [...battles, battle] }
    }
    case 'queue.enqueue': {
      const song = catalogSong ?? state.catalog.find(song => song.id === action.songId)
      if (!song) return state
      const cutoff = Date.now() - QUEUE_COOLDOWN_MS
      const isRecentDuplicate = (entry: Pick<QueueEntry, 'songId' | 'singerDeviceId' | 'createdAt'>) =>
        entry.songId === action.songId && entry.singerDeviceId === action.deviceId && Date.parse(entry.createdAt) > cutoff
      if (state.queue.some(isRecentDuplicate) || state.history.some(isRecentDuplicate)) return state
      const entry = {
        id: uuid(),
        songId: action.songId,
        song,
        singerName: action.singerName.trim().slice(0, 80) || 'Unknown',
        singerDeviceId: action.deviceId,
        status: 'queued' as const,
        createdAt: nowIso(),
      }
      const queue = action.preParty ? fairQueueInsert(state.queue, entry) : [...state.queue, entry]
      const battles = state.battles ?? []
      const excluded = new Set(battles.filter(b => b.status !== 'declined').flatMap(b => b.singers.map(s => s.entryId)))
      // The newly queued request can challenge only one available earlier request.
      const first = queue.find(item => item.id !== entry.id && item.status === 'queued' &&
        item.songId === entry.songId && item.singerDeviceId !== entry.singerDeviceId &&
        !excluded.has(item.id))
      if (!first) return { ...state, queue }
      const battle = proposeBattle(uuid(), first.songId,
        battleSinger(state, first, first.singerDeviceId!), battleSinger(state, entry, entry.singerDeviceId))
      return { ...state, queue, battles: battle ? [...battles, battle] : battles }
    }

    case 'queue.requeue': {
      const historyEntry = state.history.find(entry => entry.id === action.historyId)
      const song = historyEntry && getQueueSong(state, historyEntry)
      if (!historyEntry || !song) return state

      const previousBattle = state.battles?.find(battle => battle.status === 'finished' &&
        battle.songId === historyEntry.songId && battle.singers.some(singer => singer.entryId === historyEntry.id))
      if (previousBattle) {
        const entries = previousBattle.singers.map(singer => ({
          id: uuid(), songId: previousBattle.songId, song, singerName: singer.name,
          singerDeviceId: singer.deviceId, status: 'queued' as const, createdAt: nowIso(),
        }))
        const battle = {
          ...previousBattle,
          id: uuid(),
          singers: previousBattle.singers.map((singer, index) => ({ ...singer, entryId: entries[index].id })) as [BattleSinger, BattleSinger],
          decisions: Object.fromEntries(previousBattle.singers.map(singer => [singer.deviceId, 'accept'])) as Record<string, 'accept'>,
          status: 'confirmed' as const,
          activeSinger: 0 as const,
          scores: [0, 0] as [number, number],
          winner: undefined,
          awardedPoints: undefined,
        }
        return { ...state, queue: [...state.queue, ...entries], battles: [...(state.battles ?? []), battle] }
      }

      const entry = {
        id: uuid(), songId: historyEntry.songId, song, singerName: historyEntry.singerName,
        ...(historyEntry.singerDeviceId ? { singerDeviceId: historyEntry.singerDeviceId } : {}),
        status: 'queued' as const, createdAt: nowIso(),
      }
      return { ...state, queue: [...state.queue, entry] }
    }

    case 'queue.move':
    case 'queue.reorder': {
      const rows = battleQueueRows(state.queue, state.battles).filter(row => row.entry.status === 'queued')
      const index = rows.findIndex(row => row.id === action.entryId || row.partner?.id === action.entryId)
      if (index < 0) return state
      const target = action.type === 'queue.reorder'
        ? rows.findIndex(row => row.id === action.targetEntryId || row.partner?.id === action.targetEntryId)
        : index + (action.direction === 'up' ? -1 : 1)
      if (target < 0 || target >= rows.length || target === index) return state

      const [item] = rows.splice(index, 1)
      rows.splice(target, 0, item)
      const waiting = rows.flatMap(row => row.partner ? [row.entry, row.partner] : [row.entry])
      let next = 0
      return { ...state, queue: state.queue.map(entry => entry.status === 'queued' ? waiting[next++] : entry) }
    }

    case 'queue.remove': {
      const battle = state.battles?.find(item => item.status === 'confirmed' && item.singers.some(singer => singer.entryId === action.entryId))
      const removed = new Set(battle?.singers.map(singer => singer.entryId) ?? [action.entryId])
      const nextQueue = state.queue.filter(q => !removed.has(q.id))
      const nowPlayingEntryId = state.nowPlayingEntryId === action.entryId ? null : state.nowPlayingEntryId
      const isPlaying = nowPlayingEntryId ? state.isPlaying : false
      return { ...state, queue: nextQueue, battles: cancelPendingBattles(state, action.entryId), nowPlayingEntryId, isPlaying, score: nowPlayingEntryId ? state.score : 0 }
    }

    case 'queue.removeOwn': {
      const entry = state.queue.find(item => item.id === action.entryId)
      if (!entry || !action.deviceId || entry.singerDeviceId !== action.deviceId || entry.status !== 'queued' || state.nowPlayingEntryId === entry.id) return state
      return { ...state, queue: state.queue.filter(item => item !== entry), battles: cancelPendingBattles(state, entry.id) }
    }

    case 'queue.skip': {
      const nextQueue = state.queue.map((q) => (q.id === action.entryId ? { ...q, status: 'skipped' as const, readyToken: undefined } : q))
      return { ...state, queue: nextQueue, battles: cancelPendingBattles(state, action.entryId) }
    }

    case 'queue.ready': {
      const entry = state.queue.find((item) => item.id === action.entryId && item.status === 'queued' && item.singerDeviceId)
      if (!entry) return state
      const battle = state.battles?.find(item => item.status === 'confirmed' && item.singers.some(singer => singer.entryId === entry.id))
      const entries = new Set(battle?.singers.map(singer => singer.entryId) ?? [entry.id])
      const needsUpdate = (item: QueueEntry) => entries.has(item.id) && item.status === 'queued' && item.singerDeviceId && (action.ready || Boolean(item.readyToken) || item.readyNotified || item.readyAcknowledged)
      if (!state.queue.some(needsUpdate)) return state
      return { ...state, queue: state.queue.map(item => needsUpdate(item) ? { ...item, readyToken: action.ready ? uuid() : undefined, readyNotified: action.ready, readyAcknowledged: false } : item) }
    }

    case 'queue.dismissReady': {
      const entry = state.queue.find((item) => item.id === action.entryId && item.singerDeviceId === action.deviceId && item.readyToken === action.readyToken)
      if (!entry) return state
      return { ...state, queue: state.queue.map((item) => item === entry ? { ...item, readyToken: undefined, readyNotified: true, readyAcknowledged: true } : item) }
    }

    case 'playback.startNext':
    case 'playback.startEntry': {
      if (action.type === 'playback.startNext' && state.isPlaying) return state
      const selected = state.queue.find(item => item.status === 'queued' && (action.type !== 'playback.startEntry' || item.id === action.entryId))
      if (!selected || !getQueueSong(state, selected)) return state
      const ready = finishPlayback(state, now, true)
      // Merge only at playback start: invitations never remove a singer's request.
      // A declined or incomplete challenge always leaves two separate performances.
      const confirmed = ready.battles?.find(b => b.status === 'confirmed' &&
        b.singers.some(s => s.entryId === selected.id) &&
        b.singers.every(s => ready.queue.some(item => item.id === s.entryId && item.status === 'queued')))
      const partnerId = confirmed?.singers.find(s => s.entryId !== selected.id)?.entryId
      const nextBattles = confirmed ? ready.battles!.map(b => b.id === confirmed.id ? startBattle(b) : b) : cancelPendingBattles(ready, selected.id)
      // Notify the next queued singer(s) automatically as soon as playback starts.
      // Existing notices are preserved, so manually acknowledged notices do not flash again.
      const remainingQueue = ready.queue.filter(item => item.id !== partnerId && item.id !== selected.id)
      const upcoming = remainingQueue.find(item => item.status === 'queued')
      const upcomingBattle = upcoming && nextBattles?.find(b => b.status === 'confirmed' && b.singers.some(s => s.entryId === upcoming.id))
      const upcomingIds = new Set(upcomingBattle?.singers.map(s => s.entryId) ?? (upcoming ? [upcoming.id] : []))

      return {
        ...ready,
        battles: nextBattles,
        queue: ready.queue.filter(item => item.id !== partnerId).map(item => item.id === selected.id ? { ...item, status: 'playing', readyToken: undefined, readyNotified: false, readyAcknowledged: false } : upcomingIds.has(item.id) && item.singerDeviceId && !item.readyNotified ? { ...item, readyToken: uuid(), readyNotified: true, readyAcknowledged: false } : item),
        nowPlayingEntryId: selected.id,
        isPlaying: true,
        score: 0,
        recentReactions: [],
      }
    }

    case 'playback.ended':
    case 'playback.stop': {
      if (action.type === 'playback.ended' && action.entryId !== state.nowPlayingEntryId) return state
      return finishPlayback(state, now, action.type === 'playback.stop')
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
      const battle = state.battles?.find(item => item.status === 'performing' && item.singers.some(singer => singer.entryId === action.entryId))
      return {
        ...state,
        reactionBursts: { ...reactionBursts, [action.deviceId]: next },
        battles: battle && reaction.weight ? state.battles?.map(item => item.id === battle.id ? scoreBattle(item, reaction.weight) : item) : state.battles,
        score: battle ? state.score : Math.max(0, state.score + reaction.weight),
        recentReactions: [...state.recentReactions.slice(-63), reactionEvent],
      }
    }

    case 'party.reset': {
      return { ...createDefaultState(), eventId: uuid(), catalog: state.catalog, audioLevels: state.audioLevels }
    }

    case 'theme.set': {
      return { ...state, themeId: action.themeId }
    }

    case 'leaderboard.setVisible': {
      return state.leaderboardVisible === action.visible ? state : { ...state, leaderboardVisible: action.visible }
    }

    case 'audio.setLevels': {
      const current = state.audioLevels
      const { youtube, boom, applause, idle = current.idle, previewSeconds = current.previewSeconds, idleMusicEnabled = current.idleMusicEnabled } = action.levels
      const fadeSeconds = Math.min(action.levels.fadeSeconds ?? current.fadeSeconds, maxFadeSeconds(previewSeconds))
      return current.youtube === youtube && current.boom === boom && current.applause === applause && current.idle === idle &&
        current.previewSeconds === previewSeconds && current.fadeSeconds === fadeSeconds && current.idleMusicEnabled === idleMusicEnabled
        ? state : { ...state, audioLevels: { youtube, boom, applause, idle, previewSeconds, fadeSeconds, idleMusicEnabled } }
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
