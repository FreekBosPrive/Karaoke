// Pure battle state transitions. Playback remains owned by the existing karaoke reducer.
export type Fighter = 'male' | 'female'
export type BattleChoice = 'accept' | 'decline'
export type BattleSinger = { entryId: string; deviceId: string; name: string; fighter: Fighter }
export type Battle = {
  id: string
  songId: string
  singers: [BattleSinger, BattleSinger]
  decisions: Record<string, BattleChoice>
  status: 'inviting' | 'declined' | 'confirmed' | 'performing' | 'voting' | 'tiebreak' | 'finished'
  activeSinger: 0 | 1 | 'both'
  votes: Record<string, 0 | 1>
  winner?: 0 | 1
  awardedPoints?: number
  totalVotes: number
}
export function proposeBattle(id: string, songId: string, a: BattleSinger, b: BattleSinger): Battle | null {
  if (!id || !songId || !a.entryId || !b.entryId || !a.deviceId || !b.deviceId || !a.name.trim() || !b.name.trim() || a.deviceId === b.deviceId || a.entryId === b.entryId) return null
  return { id, songId, singers: [a, b], decisions: {}, status: 'inviting', activeSinger: 'both', votes: {}, totalVotes: 0 }
}
export function respondToBattle(b: Battle, deviceId: string, choice: BattleChoice): Battle {
  if (b.status !== 'inviting' || (choice !== 'accept' && choice !== 'decline') || !b.singers.some(s => s.deviceId === deviceId) || b.decisions[deviceId]) return b
  const decisions = { ...b.decisions, [deviceId]: choice }
  return { ...b, decisions, status: choice === 'decline' ? 'declined' : b.singers.every(s => decisions[s.deviceId] === 'accept') ? 'confirmed' : 'inviting' }
}
export function startBattle(b: Battle): Battle {
  return b.status === 'confirmed' ? { ...b, status: 'performing' } : b
}
export function handoffBattle(b: Battle, singer: 0 | 1 | 'both'): Battle {
  return b.status === 'performing' && (singer === 0 || singer === 1 || singer === 'both') ? { ...b, activeSinger: singer } : b
}
export function openBattleVote(b: Battle): Battle {
  return b.status === 'performing' ? { ...b, status: 'voting', votes: {}, totalVotes: 0 } : b
}
export function voteBattle(b: Battle, deviceId: string, singer: 0 | 1): Battle {
  if (!['voting', 'tiebreak'].includes(b.status) || !deviceId || (singer !== 0 && singer !== 1) || Object.hasOwn(b.votes, deviceId) || b.singers.some(s => s.deviceId === deviceId)) return b
  return { ...b, votes: { ...b.votes, [deviceId]: singer } }
}
export function closeBattleVote(b: Battle): Battle {
  if (b.status !== 'voting' && b.status !== 'tiebreak') return b
  const votes = Object.values(b.votes)
  const a = votes.filter(v => v === 0).length
  const c = votes.length - a
  if (votes.length === 0) return b
  const totalVotes = b.totalVotes + votes.length
  if (a === c) return { ...b, status: 'tiebreak', votes: {}, totalVotes }
  return { ...b, status: 'finished', winner: a > c ? 0 : 1, awardedPoints: totalVotes, totalVotes }
}

/** Find a safe invitation pair without changing queue order or playback. */
export function findBattlePair(
  queue: ReadonlyArray<{ id: string; songId: string; singerDeviceId?: string; singerName: string; status: string }>,
  excludedEntryIds: ReadonlySet<string> = new Set(),
): [string, string] | null {
  for (let i = 0; i < queue.length; i++) {
    const a = queue[i]
    if (a.status !== 'queued' || !a.singerDeviceId || excludedEntryIds.has(a.id)) continue
    for (let j = i + 1; j < queue.length; j++) {
      const b = queue[j]
      if (b.status === 'queued' && b.songId === a.songId && b.singerDeviceId &&
          b.singerDeviceId !== a.singerDeviceId && !excludedEntryIds.has(b.id)) {
        return [a.id, b.id]
      }
    }
  }
  return null
}
