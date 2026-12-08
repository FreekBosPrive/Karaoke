import type { KaraokeSchedule } from '../app/useScheduleTime'

export function KaraokeCountdown({ schedule, now, playing, stage }: {
  schedule?: KaraokeSchedule | null; now: number; playing: boolean; stage?: boolean
}) {
  if (!schedule) return null
  const upcoming = now < schedule.startsAt
  const ended = now >= schedule.endsAt
  if (ended && !playing) return null
  const seconds = Math.max(0, Math.ceil(((upcoming ? schedule.startsAt : schedule.endsAt) - now) / 1000))
  const minutes = Math.floor(seconds / 60)
  const clock = [minutes >= 60 ? Math.floor(minutes / 60) : null, minutes % 60, seconds % 60]
    .filter(part => part !== null).map((part, index) => index ? String(part).padStart(2, '0') : String(part)).join(':')
  const label = upcoming ? 'Karaoke starts in' : ended ? 'Final performance' : 'Karaoke ends in'
  return <div className={stage
    ? 'pointer-events-none absolute right-4 top-4 z-[70] flex items-center gap-2 rounded-full bg-black/80 px-4 py-2 text-sm text-white sm:text-base'
    : 'mb-3 flex items-center justify-between gap-2 rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-sm'}>
    <span>{label}</span>
    {!ended && <span className="font-bold tabular-nums text-amber-200">{clock}</span>}
  </div>
}
