export const BURST_CAPACITY = 8
const DRAIN_MS_PER_TAP = 650

export type ReactionBurst = { charge: number; updatedAt: number; locked: boolean }

export function readBurst(buffer: ReactionBurst | undefined, now: number) {
  if (!buffer) return { charge: 0, locked: false }
  const grace = buffer.locked ? 0 : DRAIN_MS_PER_TAP
  const elapsed = Math.max(0, now - buffer.updatedAt - grace)
  const charge = Math.max(0, buffer.charge - elapsed / DRAIN_MS_PER_TAP)
  return { charge, locked: buffer.locked && charge > 0 }
}

export function tapBurst(buffer: ReactionBurst | undefined, now: number): ReactionBurst | null {
  const current = readBurst(buffer, now)
  if (current.locked) return null
  const charge = Math.min(BURST_CAPACITY, current.charge + 1)
  return { charge, updatedAt: now, locked: charge === BURST_CAPACITY }
}
