import { useEffect, useState } from 'react'
import { Link, useOutletContext } from 'react-router-dom'
import type { DeviceIdentity } from '../app/useDeviceIdentity'

const endpoint = '/api/party-music'
type Song = { videoId: string; artist: string; title: string }
type Playlist = { open: boolean; songs: Song[]; queuedVideoIds: string[] }

export function GuestPartyLink() {
  const [open, setOpen] = useState(false)
  useEffect(() => {
    const lifetime = new AbortController()
    const refresh = async () => {
      try {
        const signal = AbortSignal.any([lifetime.signal, AbortSignal.timeout(3000)])
        const response = await fetch(`${endpoint}?view=guest-status`, { cache: 'no-store', signal })
        const data = response.ok ? await response.json() as { open?: boolean } : null
        if (!lifetime.signal.aborted) setOpen(data?.open === true)
      } catch { if (!lifetime.signal.aborted) setOpen(false) }
    }
    void refresh()
    window.addEventListener('focus', refresh)
    return () => { lifetime.abort(); window.removeEventListener('focus', refresh) }
  }, [])
  return open ? <Link to="/party-songs" className="mb-4 block rounded-xl bg-[var(--accent-a)] p-3 text-center font-semibold text-black">Request a 1970s party song</Link> : null
}

export function GuestPartySongs() {
  const { deviceId, displayName } = useOutletContext<DeviceIdentity>()
  const [playlist, setPlaylist] = useState<Playlist>()
  const [search, setSearch] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')

  useEffect(() => {
    const lifetime = new AbortController()
    const load = async () => {
      try {
        const signal = AbortSignal.any([lifetime.signal, AbortSignal.timeout(8000)])
        const response = await fetch(`${endpoint}?view=guest`, { cache: 'no-store', signal })
        if (!response.ok) throw new Error('Playlist unavailable')
        const next = await response.json() as Playlist
        if (!lifetime.signal.aborted) setPlaylist(next)
      } catch { if (!lifetime.signal.aborted) setMessage('Couldn’t load party songs. Karaoke is still available.') }
    }
    void load()
    return () => lifetime.abort()
  }, [])

  const request = async (videoId: string) => {
    const requestedBy = displayName.trim().slice(0, 80)
    if (!requestedBy) { setMessage('Set your display name before requesting a track.'); return }
    setBusy(true)
    try {
      const response = await fetch(endpoint, {
        method: 'POST', headers: { 'content-type': 'application/json' }, signal: AbortSignal.timeout(8000),
        body: JSON.stringify({ type: 'queue.request', deviceId, requestedBy, videoId }),
      })
      if (!response.ok) throw new Error('Request rejected')
      setPlaylist(current => current && { ...current, queuedVideoIds: [...current.queuedVideoIds, videoId] })
      setMessage('Added to the party queue.')
    } catch { setMessage('Couldn’t add that song. It may already be queued, requests may be closed, or you may have two requests waiting.') }
    finally { setBusy(false) }
  }

  return <section className="space-y-3" aria-label="Party song requests">
    <h1 className="text-xl font-semibold">1970s party requests</h1>
    {playlist?.open ? <>
      <label className="block">Search artist or song
        <input type="search" value={search} onChange={event => setSearch(event.currentTarget.value)} className="mt-1 block w-full rounded-xl bg-black/40 p-3" />
      </label>
      <p role="status">{message}</p>
      <ul className="space-y-2">
        {playlist.songs.filter(song => `${song.artist} ${song.title}`.toLowerCase().includes(search.trim().toLowerCase())).map(song => {
          const queued = playlist.queuedVideoIds.includes(song.videoId)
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
