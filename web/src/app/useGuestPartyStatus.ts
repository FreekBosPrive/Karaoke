import { useEffect, useState } from 'react'
import { getState } from '../state/store'
import { refreshForRelease, startSiteMutation, withReleaseCheck, type ReleaseStatus } from './siteRelease'
import type { KaraokeSchedule } from './useScheduleTime'
import type { PartySong } from '../ui/PartySongPopularity'

export const partyEndpoint = '/api/party-music'
export type PartyStatus = { mode: 'pre-party' | 'karaoke' | 'after-party'; schedule?: KaraokeSchedule | null; open: boolean; queuedVideoIds: string[]; nowPlayingVideoId: string | null; queuedSongs?: PartySong[] } & ReleaseStatus

export async function partyFetch(path: string, init?: RequestInit, parent?: AbortSignal) {
  const controller = new AbortController()
  const abort = () => controller.abort()
  if (parent?.aborted) abort()
  else parent?.addEventListener('abort', abort, { once: true })
  const timer = window.setTimeout(abort, 8000)
  const done = init?.method === 'POST' ? startSiteMutation() : undefined
  try {
    const response = await fetch(path, { ...init, signal: controller.signal })
    if (!response.ok) throw new Error('Party request failed')
    return await response.json() as unknown
  } finally {
    done?.()
    window.clearTimeout(timer)
    parent?.removeEventListener('abort', abort)
  }
}

export function useGuestPartyStatus() {
  const [status, setStatus] = useState<PartyStatus | null>(null)
  useEffect(() => {
    const lifetime = new AbortController()
    let pending = false
    const refresh = async () => {
      if (document.hidden || pending) return
      pending = true
      try {
        const next = await partyFetch(withReleaseCheck(`${partyEndpoint}?view=guest-status`), { cache: 'no-store' }, lifetime.signal) as PartyStatus
        if (!lifetime.signal.aborted) {
          setStatus(next)
          refreshForRelease(next, getState().isPlaying)
        }
      } catch { if (!lifetime.signal.aborted) setStatus(null) }
      finally { pending = false }
    }
    void refresh()
    const timer = window.setInterval(() => void refresh(), 8000)
    document.addEventListener('visibilitychange', refresh)
    window.addEventListener('pageshow', refresh)
    window.addEventListener('online', refresh)
    return () => {
      lifetime.abort()
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', refresh)
      window.removeEventListener('pageshow', refresh)
      window.removeEventListener('online', refresh)
    }
  }, [])
  return status
}
