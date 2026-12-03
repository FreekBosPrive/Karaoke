import { useCallback, useEffect, useState } from 'react'

export type Mode = 'pre-party' | 'karaoke' | 'after-party'
export type OptionalMode = Exclude<Mode, 'karaoke'>
export type Encore = { id: string; singerName: string; songTitle: string }
type PartyMusicState = { mode: Mode; enabledModes: Record<OptionalMode, boolean>; playlistId: string | null; nowPlayingId: string | null; playbackId: string | null; overlayInterval?: number; encore?: (Encore & { playbackId: string }) | null; queue: { id: string; videoId: string; requestedBy?: string }[] }
type PartyMusicResponse = { state: PartyMusicState; revision: number; changed?: boolean }

export function useHostParty() {
  const [data, setData] = useState<PartyMusicResponse | null>(null)
  const [error, setError] = useState('')
  const [unavailable, setUnavailable] = useState(false)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    const controller = new AbortController()
    const refresh = async () => {
      try {
        const response = await fetch('/api/party-music', { credentials: 'include', cache: 'no-store', signal: controller.signal })
        if (!response.ok) throw new Error('Party mode service unavailable')
        const next = await response.json() as PartyMusicResponse
        if (!controller.signal.aborted) {
          setData(current => !current || next.revision >= current.revision ? next : current)
          setUnavailable(false)
        }
      } catch {
        if (!controller.signal.aborted) setUnavailable(true)
      }
    }
    void refresh()
    const interval = window.setInterval(() => void refresh(), 5000)
    return () => { controller.abort(); window.clearInterval(interval) }
  }, [])

  const send = useCallback(async (action: { type: string; [key: string]: unknown }) => {
    setBusy(true)
    try {
      const response = await fetch('/api/party-music', {
        method: 'POST', credentials: 'include',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(action),
      })
      if (!response.ok) throw new Error('Party mode change rejected')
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
      setBusy(false)
    }
  }, [])

  return { data, error, unavailable, busy, send }
}
