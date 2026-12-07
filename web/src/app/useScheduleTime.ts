import { useEffect, useState } from 'react'

export type KaraokeSchedule = { startsAt: number; endsAt: number }

export function useScheduleTime(schedule?: KaraokeSchedule | null) {
  const [now, setNow] = useState(Date.now)
  const startsAt = schedule?.startsAt
  const endsAt = schedule?.endsAt
  useEffect(() => {
    if (startsAt === undefined || endsAt === undefined) return
    const tick = () => setNow(Date.now())
    tick()
    const timer = window.setInterval(tick, 1000)
    return () => window.clearInterval(timer)
  }, [startsAt, endsAt])
  return now
}
