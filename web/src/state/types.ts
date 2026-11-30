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
  singerName: string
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
  deviceId: string
  at: string
}

export type KaraokeState = {
  catalog: Song[]
  queue: QueueEntry[]
  nowPlayingEntryId: string | null
  isPlaying: boolean
  score: number
  leaderboard: LeaderboardEntry[]
  lastReaction: ReactionEvent | null
  themeId: string
}

export const REACTIONS: Array<{ key: ReactionEmoji; emoji: string; weight: number; label: string }> = [
  { key: 'fire', emoji: '🔥', weight: 3, label: '+3' },
  { key: 'heart', emoji: '❤️', weight: 2, label: '+2' },
  { key: 'thumbsUp', emoji: '👍', weight: 1, label: '+1' },
  { key: 'neutral', emoji: '😐', weight: 0, label: '0' },
  { key: 'lol', emoji: '😂', weight: -2, label: '-2' },
  { key: 'thumbsDown', emoji: '👎', weight: -3, label: '-3' },
  { key: 'puke', emoji: '🤮', weight: -4, label: '-4' },
]

export type KaraokeAction =
  | { type: 'queue.enqueue'; songId: string; singerName: string }
  | { type: 'queue.move'; entryId: string; direction: 'up' | 'down' }
  | { type: 'queue.remove'; entryId: string }
  | { type: 'queue.skip'; entryId: string }
  | { type: 'playback.startNext' }
  | { type: 'playback.stop' }
  | { type: 'reaction.send'; emoji: ReactionEmoji; deviceId: string }
  | { type: 'party.reset' }
  | { type: 'theme.set'; themeId: string }

export type WireAction = {
  actionId: string
  senderId: string
  action: KaraokeAction
}
