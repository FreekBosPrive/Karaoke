import { useEffect, useState } from 'react'
import type { DeviceIdentity } from '../app/useDeviceIdentity'
import { partyEndpoint, partyFetch } from '../app/useGuestPartyStatus'
import { startSiteMutation } from '../app/siteRelease'
import { PartySongPopularity, type PartySong } from '../ui/PartySongPopularity'

type Playlist = { open: boolean; songs: PartySong[] }

export function GuestPartySongs({ identity: { deviceId, displayName }, queuedVideoIds, nowPlayingVideoId }: {
  identity: DeviceIdentity; queuedVideoIds: string[]; nowPlayingVideoId: string | null
}) {
  const [playlist, setPlaylist] = useState<Playlist>()
  const [search, setSearch] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [submitted, setSubmitted] = useState<string>()

  useEffect(() => {
    if (!submitted) return
    const timer = window.setTimeout(() => setSubmitted(undefined), 9000)
    return () => window.clearTimeout(timer)
  }, [submitted])

  useEffect(() => {
    const lifetime = new AbortController()
    const load = async () => {
      try {
        const next = await partyFetch(`${partyEndpoint}?view=guest`, { cache: 'no-store' }, lifetime.signal) as Playlist
        if (!lifetime.signal.aborted) setPlaylist(next)
      } catch { if (!lifetime.signal.aborted) setMessage('Couldn’t load party songs. Please try refreshing.') }
    }
    let version: string | undefined
    const check = async () => {
      if (document.hidden) return
      try {
        const response = await fetch('/api/catalog?view=versions', { cache: 'no-store', signal: lifetime.signal })
        if (!response.ok) return
        const data = await response.json() as { seventies: string }
        if (version !== undefined && data.seventies !== version) await load()
        version = data.seventies
      } catch { /* Retry on the next poll. */ }
    }
    void load()
    void check()
    const interval = window.setInterval(() => void check(), 8000)
    return () => { lifetime.abort(); window.clearInterval(interval) }
  }, [])

  const request = async (videoId: string) => {
    const requestedBy = displayName.trim().slice(0, 80)
    if (!requestedBy) { setMessage('Set your display name before requesting a track.'); return }
    const done = startSiteMutation()
    setBusy(true)
    try {
      await partyFetch(partyEndpoint, {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ type: 'queue.request', deviceId, requestedBy, videoId }),
      })
      setSubmitted(videoId)
      setMessage('Added to the party queue.')
    } catch { setMessage('Couldn’t add that song. It may already be queued, requests may be closed, or you may have two requests waiting.') }
    finally { done(); setBusy(false) }
  }

  const songsById = new Map(playlist?.songs.map(song => [song.videoId, song]))
  const playing = nowPlayingVideoId ? songsById.get(nowPlayingVideoId) : undefined
  const upcoming = [...queuedVideoIds, ...(submitted && !queuedVideoIds.includes(submitted) ? [submitted] : [])]
    .filter(videoId => videoId !== nowPlayingVideoId)

  return <section className="space-y-3" aria-label="Party song requests">
    {playlist?.open ? <>
      <div className="space-y-2 rounded-xl bg-white/5 p-3">
        <h1 className="text-xl font-semibold">Party queue</h1>
        {playing && <p><strong>Now playing:</strong> {playing.title} — {playing.artist}{' '}<PartySongPopularity stars={playing.popularityStars} /></p>}
        {upcoming.length > 0 ? <ol className="list-decimal space-y-1 pl-6" aria-label="Upcoming songs">
          {upcoming.map(videoId => {
            const song = songsById.get(videoId)
            return <li key={videoId}>{song ? `${song.title} — ${song.artist}` : 'Party track'}{' '}<PartySongPopularity stars={song?.popularityStars} /></li>
          })}
        </ol> : <p>No songs waiting. Request one below!</p>}
      </div>
      <h2 className="text-xl font-semibold">1970s party requests</h2>
      <label className="block">Search artist or song
        <input type="search" value={search} onChange={event => setSearch(event.currentTarget.value)} className="mt-1 block w-full rounded-xl bg-black/40 p-3" />
      </label>
      <p role="status">{message}</p>
      <ul className="space-y-2">
        {playlist.songs.filter(song => `${song.artist} ${song.title}`.toLowerCase().includes(search.trim().toLowerCase())).map(song => {
          const queued = song.videoId === submitted || queuedVideoIds.includes(song.videoId)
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
