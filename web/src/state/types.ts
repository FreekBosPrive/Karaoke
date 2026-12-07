import type { Battle, BattleChoice, Fighter } from './battle'
import type { ReactionBurst } from './reactionBurst'

export type PlaybackProgress = {
  entryId: string
  position: number
  duration: number
}

export type AudioLevels = { youtube: number; boom: number; applause: number; idle: number; previewSeconds: number; fadeSeconds: number; idleMusicEnabled: boolean }
type AudioUpdate = Pick<AudioLevels, 'youtube' | 'boom' | 'applause'> & Partial<AudioLevels>

export const DEFAULT_AUDIO_LEVELS: AudioLevels = { youtube: 80, boom: 50, applause: 50, idle: 35, previewSeconds: 10, fadeSeconds: 2, idleMusicEnabled: true }
export const MIN_PREVIEW_SECONDS = 5
export const MAX_PREVIEW_SECONDS = 60
export const maxFadeSeconds = (previewSeconds: number) => Math.min(10, Math.floor(previewSeconds / 2))

export function validAudioLevels(value: unknown): value is AudioUpdate {
  if (!value || typeof value !== 'object') return false
  const { youtube, boom, applause, idle, previewSeconds, fadeSeconds, idleMusicEnabled } = value as Partial<AudioLevels>
  const levels = idle === undefined ? [youtube, boom, applause] : [youtube, boom, applause, idle]
  return levels.every(level => typeof level === 'number' && Number.isInteger(level) && level >= 0 && level <= 100) &&
    (idleMusicEnabled === undefined || typeof idleMusicEnabled === 'boolean') &&
    (previewSeconds === undefined || Number.isInteger(previewSeconds) && previewSeconds >= MIN_PREVIEW_SECONDS && previewSeconds <= MAX_PREVIEW_SECONDS) &&
    (fadeSeconds === undefined || Number.isInteger(fadeSeconds) && fadeSeconds >= 0 && fadeSeconds <= maxFadeSeconds(previewSeconds ?? MAX_PREVIEW_SECONDS))
}

export type Song = {
  id: string
  title: string
  artist: string
  youtubeId: string
}

export type QueueEntryStatus = 'queued' | 'playing' | 'done' | 'skipped'

export type QueueEntry = {
  id: string
  songId: string
  song?: Song
  singerName: string
  singerDeviceId?: string
  canNotify?: boolean
  readyToken?: string
  status: QueueEntryStatus
  createdAt: string
}

export type LeaderboardEntry = {
  id: string
  singerName: string
  songTitle: string
  score: number
  finishedAt: string
}

export type HistoryEntry = Pick<QueueEntry, 'id' | 'songId' | 'song' | 'singerName' | 'singerDeviceId' | 'createdAt'> & {
  finishedAt?: string
  score?: number
  stopped?: boolean
}

export type ReactionEmoji =
  | 'fire'
  | 'heart'
  | 'thumbsUp'
  | 'neutral'
  | 'lol'
  | 'thumbsDown'
  | 'puke'

export type ReactionEvent = {
  id: string
  emoji: ReactionEmoji
  at: string
}

export type KaraokeState = {
  catalog: Song[]
  queue: QueueEntry[]
  battles?: Battle[]
  battleFighters?: Record<string, Fighter>
  history: HistoryEntry[]
  nowPlayingEntryId: string | null
  isPlaying: boolean
  score: number
  leaderboard: LeaderboardEntry[]
  leaderboardVisible: boolean
  audioLevels: AudioLevels
  lastPerformance?: LeaderboardEntry
  recentReactions: ReactionEvent[]
  themeId: string
  reactionBursts?: Record<string, ReactionBurst>
  reactionBurst?: ReactionBurst
}

export const REACTIONS: Array<{ key: ReactionEmoji; emoji: string; weight: number; label: string }> = [
  { key: 'fire', emoji: '🔥', weight: 3, label: 'Fire' },
  { key: 'heart', emoji: '❤️', weight: 2, label: 'Heart' },
  { key: 'thumbsUp', emoji: '👏', weight: 1, label: 'Applause' },
  { key: 'neutral', emoji: '😐', weight: 0, label: 'Neutral' },
  { key: 'lol', emoji: '😂', weight: -2, label: 'Laughing' },
  { key: 'thumbsDown', emoji: '👎', weight: -3, label: 'Thumbs down' },
  { key: 'puke', emoji: '🤮', weight: -4, label: 'Puke' },
]

export type KaraokeAction =
  | { type: 'battle.setFighter'; deviceId: string; fighter: Fighter }
  | { type: 'battle.respond'; battleId: string; deviceId: string; choice: BattleChoice }
  | { type: 'battle.handoff'; battleId: string; singer: 0 | 1 | 'both' }
  | { type: 'battle.challenge'; entryId: string; deviceId: string; singerName: string; preParty?: boolean }
  | { type: 'battle.openVote'; battleId: string }
  | { type: 'battle.vote'; battleId: string; deviceId: string; singer: 0 | 1 }
  | { type: 'battle.closeVote'; battleId: string }
  | { type: 'queue.enqueue'; songId: string; singerName: string; deviceId: string; preParty?: boolean }
  | { type: 'queue.move'; entryId: string; direction: 'up' | 'down' }
  | { type: 'queue.reorder'; entryId: string; targetEntryId: string }
  | { type: 'queue.remove'; entryId: string }
  | { type: 'queue.removeOwn'; entryId: string; deviceId: string }
  | { type: 'queue.skip'; entryId: string }
  | { type: 'queue.ready'; entryId: string; ready: boolean }
  | { type: 'queue.dismissReady'; entryId: string; deviceId: string; readyToken: string }
  | { type: 'playback.startNext' }
  | { type: 'playback.startEntry'; entryId: string }
  | { type: 'playback.stop' }
  | { type: 'playback.ended'; entryId: string; viewerId: string }
  | { type: 'reaction.send'; emoji: ReactionEmoji; deviceId: string; entryId: string }
  | { type: 'party.reset' }
  | { type: 'leaderboard.setVisible'; visible: boolean }
  | { type: 'audio.setLevels'; levels: AudioUpdate }
  | { type: 'theme.set'; themeId: string }

export const QUEUE_COOLDOWN_MS = 10_000
