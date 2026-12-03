import { useEffect, useState } from 'react'
import { Link, useOutletContext } from 'react-router-dom'
import type { DeviceIdentity } from '../app/useDeviceIdentity'

const endpoint = '/api/party-music'
type Song = { videoId: string; artist: string; title: string }
type Playlist = { open: boolean; songs: Song[]; queuedVideoIds: string[] }
type PartyStatus = Pick<Playlist, 'open' | 'queuedVideoIds'> & { mode: string }

async function partyFetch(path: string, init?: RequestInit, parent?: AbortSignal) {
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

function useGuestPartyStatus() {
  const [status, setStatus] = useState<PartyStatus | null>(null)
  useEffect(() => {
    const lifetime = new AbortController()
    let pending = false
    const refresh = async () => {
      if (document.hidden || pending) return
      pending = true
      try {
        const next = await partyFetch(`${endpoint}?view=guest-status`, { cache: 'no-store' }, lifetime.signal) as PartyStatus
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

export function GuestPartyLink() {
  const status = useGuestPartyStatus()
  if (status?.mode === 'after-party') return <p className="mb-4 rounded-xl bg-white/10 p-3 text-center">After-party is on! <Link to="/leaderboard" className="underline">See tonight’s karaoke scores</Link>.</p>
  return status?.open ? <Link to="/party-songs" className="mb-4 block rounded-xl bg-[var(--accent-a)] p-3 text-center font-semibold text-black">Request a 1970s party song</Link> : null
}

export function GuestPartySongs() {
  const { deviceId, displayName } = useOutletContext<DeviceIdentity>()
  const [playlist, setPlaylist] = useState<Playlist>()
  const [search, setSearch] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [submitted, setSubmitted] = useState<string>()
  const status = useGuestPartyStatus()

  useEffect(() => {
    if (!submitted) return
    const timer = window.setTimeout(() => setSubmitted(undefined), 9000)
    return () => window.clearTimeout(timer)
  }, [submitted])

  useEffect(() => {
    const lifetime = new AbortController()
    const load = async () => {
      try {
        const next = await partyFetch(`${endpoint}?view=guest`, { cache: 'no-store' }, lifetime.signal) as Playlist
        if (!lifetime.signal.aborted) setPlaylist(next)
      } catch { if (!lifetime.signal.aborted) setMessage('Couldn’t load party songs. Karaoke is still available.') }
    }
    void load()
    return () => lifetime.abort()
  }, [status?.open])

  const request = async (videoId: string) => {
    const requestedBy = displayName.trim().slice(0, 80)
    if (!requestedBy) { setMessage('Set your display name before requesting a track.'); return }
    setBusy(true)
    try {
      await partyFetch(endpoint, {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ type: 'queue.request', deviceId, requestedBy, videoId }),
      })
      setSubmitted(videoId)
      setMessage('Added to the party queue.')
    } catch { setMessage('Couldn’t add that song. It may already be queued, requests may be closed, or you may have two requests waiting.') }
    finally { setBusy(false) }
  }

  return <section className="space-y-3" aria-label="Party song requests">
    <h1 className="text-xl font-semibold">1970s party requests</h1>
    {playlist?.open && status?.open !== false ? <>
      <label className="block">Search artist or song
        <input type="search" value={search} onChange={event => setSearch(event.currentTarget.value)} className="mt-1 block w-full rounded-xl bg-black/40 p-3" />
      </label>
      <p role="status">{message}</p>
      <ul className="space-y-2">
        {playlist.songs.filter(song => `${song.artist} ${song.title}`.toLowerCase().includes(search.trim().toLowerCase())).map(song => {
          const queued = song.videoId === submitted || (status?.queuedVideoIds ?? playlist.queuedVideoIds).includes(song.videoId)
          return <li key={song.videoId} className="flex items-center justify-between gap-2 rounded-xl bg-white/5 p-3">
            <span><strong>{song.title}</strong><br />{song.artist}</span>
            <button type="button" className="min-h-11 rounded-xl bg-[var(--accent-a)] px-3 font-semibold text-black disabled:opacity-40"
              disabled={busy || queued} onClick={() => void request(song.videoId)}>{queued ? 'Queued' : 'Request'}</button>
          </li>
        })}
      </ul>
    </> : <p role="status">{message || (playlist ? 'Party requests are closed.' : 'Loading party songs…')}</p>}
  </section>
}
