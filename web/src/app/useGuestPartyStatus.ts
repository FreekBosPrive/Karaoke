import { useEffect, useState } from 'react'

export const partyEndpoint = '/api/party-music'
export type PartyStatus = { mode: 'pre-party' | 'karaoke' | 'after-party'; open: boolean; queuedVideoIds: string[]; nowPlayingVideoId: string | null }

export async function partyFetch(path: string, init?: RequestInit, parent?: AbortSignal) {
  const controller = new AbortController()
  const abort = () => controller.abort()
  if (parent?.aborted) abort()
  else parent?.addEventListener('abort', abort, { once: true })
  const timer = window.setTimeout(abort, 8000)
  try {
    const response = await fetch(path, { ...init, signal: controller.signal })
    if (!response.ok) throw new Error('Party request failed')
    return await response.json() as unknown
  } finally {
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
        const next = await partyFetch(`${partyEndpoint}?view=guest-status`, { cache: 'no-store' }, lifetime.signal) as PartyStatus
        if (!lifetime.signal.aborted) setStatus(next)
      } catch { if (!lifetime.signal.aborted) setStatus(null) }
      finally { pending = false }
    }
    void refresh()
    const timer = window.setInterval(() => void refresh(), 8000)
    document.addEventListener('visibilitychange', refresh)
    return () => { lifetime.abort(); window.clearInterval(timer); document.removeEventListener('visibilitychange', refresh) }
  }, [])
  return status
}
