// Pure battle state transitions. Playback remains owned by the existing karaoke reducer.
export type Fighter = 'male' | 'female'
export type BattleChoice = 'accept' | 'decline'
export type BattleSinger = { entryId: string; deviceId: string; name: string; fighter: Fighter; guestId?: string }
export type Battle = {
  id: string
  songId: string
  singers: [BattleSinger, BattleSinger]
  decisions: Record<string, BattleChoice>
  status: 'inviting' | 'declined' | 'confirmed' | 'performing' | 'finished'
  activeSinger: 0 | 1 | 'both'
  scores?: [number, number]
  winner?: 0 | 1
  awardedPoints?: number
}
export function proposeBattle(id: string, songId: string, a: BattleSinger, b: BattleSinger): Battle | null {
  if (!id || !songId || !a.entryId || !b.entryId || !a.deviceId || !b.deviceId || !a.name.trim() || !b.name.trim() || a.deviceId === b.deviceId || a.entryId === b.entryId) return null
  return { id, songId, singers: [a, b], decisions: {}, status: 'inviting', activeSinger: 0, scores: [0, 0] }
}
export function respondToBattle(b: Battle, deviceId: string, choice: BattleChoice): Battle {
  if (b.status !== 'inviting' || (choice !== 'accept' && choice !== 'decline') || !b.singers.some(s => s.deviceId === deviceId) || b.decisions[deviceId]) return b
  const decisions = { ...b.decisions, [deviceId]: choice }
  return { ...b, decisions, status: choice === 'decline' ? 'declined' : b.singers.every(s => decisions[s.deviceId] === 'accept') ? 'confirmed' : 'inviting' }
}
export function startBattle(b: Battle): Battle {
  return b.status === 'confirmed' ? { ...b, status: 'performing', activeSinger: 0, scores: [0, 0] } : b
}
export function handoffBattle(b: Battle, singer: 0 | 1 | 'both'): Battle {
  return b.status === 'performing' && (singer === 0 || singer === 1 || singer === 'both') && singer !== b.activeSinger ? { ...b, activeSinger: singer } : b
}
export function activeBattleSinger(b: Battle): 0 | 1 | 'both' {
  return b.activeSinger === 'both' ? 'both' : b.activeSinger === 1 ? 1 : 0
}
export function scoreBattle(b: Battle, weight: number): Battle {
  if (b.status !== 'performing') return b
  const scores: [number, number] = [...(b.scores ?? [0, 0])]
  const singer = activeBattleSinger(b)
  if (singer === 'both') {
    scores[0] = Math.max(0, scores[0] + weight)
    scores[1] = Math.max(0, scores[1] + weight)
  } else scores[singer] = Math.max(0, scores[singer] + weight)
  return { ...b, scores }
}
export function finishBattle(b: Battle): Battle {
  if (b.status !== 'performing') return b
  const [defender, challenger] = b.scores ?? [0, 0]
  return { ...b, status: 'finished', winner: challenger > defender ? 1 : 0, awardedPoints: defender + challenger }
}

export function battleQueueRows<Entry extends { id: string; status: string }>(queue: readonly Entry[], battles: readonly Battle[] = []): BattleQueueRow<Entry>[] {
  const waiting = new Map(queue.filter(entry => entry.status === 'queued').map(entry => [entry.id, entry]))
  const byEntry = new Map<string, Battle>()
  for (const battle of battles) {
    if ((battle.status === 'confirmed' && battle.singers.every(singer => waiting.has(singer.entryId))) || battle.status === 'performing') {
      for (const singer of battle.singers) byEntry.set(singer.entryId, battle)
    }
  }
  const shown = new Set<string>()
  return queue.flatMap<BattleQueueRow<Entry>>(entry => {
    if (entry.status !== 'queued' && entry.status !== 'playing') return []
    const battle = byEntry.get(entry.id)
    if (!battle) return [{ id: entry.id, entry }]
    if (shown.has(battle.id)) return []
    shown.add(battle.id)
    const partner = waiting.get(battle.singers.find(singer => singer.entryId !== entry.id)?.entryId ?? '')
    return [{ id: entry.id, entry, battle, partner }]
  })
}

type BattleQueueRow<Entry> = { id: string; entry: Entry; battle?: Battle; partner?: Entry }

export function battleQueuePositions<Entry extends { id: string; status: string }>(
  battle: Battle, queue: readonly Entry[], battles: readonly Battle[] = [],
): [number | null, number | null] {
  const rows = battleQueueRows(queue, battles).filter(row => row.entry.status === 'queued')
  return battle.singers.map(singer => {
    const index = rows.findIndex(row => row.entry.id === singer.entryId || row.partner?.id === singer.entryId)
    return index < 0 ? null : index + 1
  }) as [number | null, number | null]
}

export function ordinalPosition(position: number): string {
  const lastTwo = position % 100
  const suffix = lastTwo >= 11 && lastTwo <= 13 ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' } as Record<number, string>)[position % 10] ?? 'th'
  return `${position}${suffix}`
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
