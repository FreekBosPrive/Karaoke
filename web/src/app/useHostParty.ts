import { useCallback, useEffect, useState } from 'react'
import type { KaraokeSchedule } from './useScheduleTime'
import { getState } from '../state/store'
import { partyEndpoint, partyFetch } from './useGuestPartyStatus'
import { refreshForRelease, startSiteMutation, withReleaseCheck, type ReleaseStatus } from './siteRelease'

export type Mode = 'pre-party' | 'karaoke' | 'after-party'
export type OptionalMode = Exclude<Mode, 'karaoke'>
export type Encore = { id: string; singerName: string; songTitle: string }
type PartyMusicState = { mode: Mode; schedule?: KaraokeSchedule | null; enabledModes: Record<OptionalMode, boolean>; playlistId: string | null; nowPlayingId: string | null; playbackId: string | null; spotifyTakeover: boolean; maxOnlineVideoSeconds: number; overlayInterval?: number; encore?: (Encore & { playbackId: string }) | null; queue: { id: string; videoId: string; requestedBy?: string; song?: { title: string; artist: string } }[] }
type PartyMusicResponse = { state: PartyMusicState; revision: number; changed?: boolean } & ReleaseStatus

export function useHostParty() {
  const [data, setData] = useState<PartyMusicResponse | null>(null)
  const [error, setError] = useState('')
  const [unavailable, setUnavailable] = useState(false)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    const controller = new AbortController()
    let pending = false
    const refresh = async () => {
      if (document.hidden || pending) return
      pending = true
      try {
        const next = await partyFetch(withReleaseCheck(partyEndpoint), { credentials: 'include', cache: 'no-store' }, controller.signal) as PartyMusicResponse
        if (!controller.signal.aborted) {
          setData(current => !current || next.revision >= current.revision ? next : current)
          setUnavailable(false)
          refreshForRelease(next, getState().isPlaying)
        }
      } catch {
        if (!controller.signal.aborted) setUnavailable(true)
      } finally {
        pending = false
      }
    }
    void refresh()
    const interval = window.setInterval(() => void refresh(), 5000)
    document.addEventListener('visibilitychange', refresh)
    window.addEventListener('pageshow', refresh)
    window.addEventListener('online', refresh)
    return () => {
      controller.abort()
      window.clearInterval(interval)
      document.removeEventListener('visibilitychange', refresh)
      window.removeEventListener('pageshow', refresh)
      window.removeEventListener('online', refresh)
    }
  }, [])

  const send = useCallback(async (action: { type: string; [key: string]: unknown }) => {
    const done = startSiteMutation()
    setBusy(true)
    try {
      const response = await fetch(partyEndpoint, {
        method: 'POST', credentials: 'include',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(action),
      })
      if (!response.ok) {
        const body = await response.json().catch(() => ({})) as { error?: string }
        throw new Error(body.error === 'after_party_opener_unavailable' ? 'Couldn’t find an after-party opening song. Try Next again or choose a song manually.' :
          body.error === 'karaoke_still_playing' ? 'Finish the karaoke performance before starting the after-party music.' : 'Party mode change rejected')
      }
      const next = await response.json() as PartyMusicResponse
      setData(current => !current || next.revision >= current.revision ? next : current)
      if (action.type === 'mode.set' && next.state.mode !== action.mode) {
        setError('The live mode didn’t change. Check that the selected mode is enabled and try again.')
        return
      }
      setError(next.changed === false && ['encore.start', 'playback.startNext', 'playback.startEntry', 'playback.skip', 'queue.reorder', 'queue.remove'].includes(action.type) ? 'The queue has changed or the selection is no longer available.' : '')
      return next.state
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Party mode change failed')
    } finally {
      done()
      setBusy(false)
    }
  }, [])

  return { data, error, unavailable, busy, send }
}
