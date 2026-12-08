import { useEffect, useRef, useState } from 'react'
import type { DeviceIdentity } from '../app/useDeviceIdentity'
import { partyEndpoint, partyFetch } from '../app/useGuestPartyStatus'
import { startSiteMutation } from '../app/siteRelease'
import { usePartySongSearch, type PartySuggestion } from '../app/usePartySongSearch'
import { PartySongPopularity, type PartySong } from '../ui/PartySongPopularity'

type Playlist = { open: boolean; songs: PartySong[] }

export function GuestPartySongs({ identity: { deviceId, displayName }, queuedVideoIds, queuedSongs, nowPlayingVideoId, preParty, onQueued }: {
  preParty?: boolean; identity: DeviceIdentity; queuedVideoIds: string[]; queuedSongs?: PartySong[]; nowPlayingVideoId: string | null
  onQueued?: () => void
}) {
  const [playlist, setPlaylist] = useState<Playlist>()
  const [search, setSearch] = useState('')
  const searchInput = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [submitted, setSubmitted] = useState<PartySuggestion>()
  const { suggestions, status } = usePartySongSearch(search, Boolean(playlist?.open), 'guest-search', playlist?.songs ?? [])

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

  const request = async (song: PartySuggestion) => {
    const requestedBy = displayName.trim().slice(0, 80)
    if (!requestedBy) { setMessage('Set your display name before requesting a track.'); return }
    const done = startSiteMutation()
    setBusy(true)
    try {
      await partyFetch(partyEndpoint, {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ type: 'queue.request', deviceId, requestedBy, videoId: song.videoId, proof: song.proof }),
      })
      setSubmitted(song)
      setMessage('Added to the party queue.')
      onQueued?.()
    } catch { setMessage('Couldn’t add that song. Requests may be closed, or you may have two requests waiting.') }
    finally { done(); setBusy(false) }
  }

  const songsById = new Map([...(playlist?.songs ?? []), ...(queuedSongs ?? []), ...(submitted ? [submitted] : [])].map(song => [song.videoId, song]))
  const playing = nowPlayingVideoId ? songsById.get(nowPlayingVideoId) : undefined
  const upcoming = [...queuedVideoIds, ...(submitted && !queuedVideoIds.includes(submitted.videoId) ? [submitted.videoId] : [])]
  const playingIndex = nowPlayingVideoId ? upcoming.indexOf(nowPlayingVideoId) : -1
  if (playingIndex >= 0) upcoming.splice(playingIndex, 1)

  return <section className="space-y-3" aria-label="Party song requests">
    {playlist?.open ? <>
      <div className="space-y-2 rounded-xl bg-white/5 p-3">
        <h1 className="text-xl font-semibold">{preParty ? 'Pre-party queue' : 'Party queue'}</h1>
        {playing && <p><strong>Now playing:</strong> {playing.title} — {playing.artist}{' '}<PartySongPopularity stars={playing.popularityStars} /></p>}
        {upcoming.length > 0 ? <ol className="list-decimal space-y-1 pl-6" aria-label="Upcoming songs">
          {upcoming.map((videoId, index) => {
            const song = songsById.get(videoId)
            return <li key={`${videoId}-${index}`}>{song ? `${song.title} — ${song.artist}` : 'Party track'}{' '}<PartySongPopularity stars={song?.popularityStars} /></li>
          })}
        </ol> : <p>No songs waiting. Request one below!</p>}
      </div>
      <h2 className="text-xl font-semibold">{preParty ? 'Find a pre-party song' : 'Find a party song'}</h2>
      <form role="search" onSubmit={event => { event.preventDefault(); searchInput.current?.blur() }}>
        <label className="block">Search artist or song
          <input ref={searchInput} type="search" enterKeyHint="search" value={search} maxLength={100} placeholder="e.g. ABBA or Dancing Queen" onChange={event => { setSearch(event.currentTarget.value); setMessage('') }} className="mt-1 block w-full rounded-xl bg-black/40 p-3" />
        </label>
      </form>
      <p role="status">{message}</p>
      <ul className="space-y-2">
        {suggestions.map(song => {
          return <li key={song.videoId} className="flex items-center justify-between gap-2 rounded-xl bg-white/5 p-3">
            <span><strong>{song.title}</strong><br />{song.artist}</span>
            <button type="button" className="min-h-11 rounded-xl bg-[var(--accent-a)] px-3 font-semibold text-black disabled:opacity-40"
              disabled={busy} onClick={() => void request(song)}>{preParty ? 'Queue' : 'Add to queue'}</button>
          </li>
        })}
      </ul>
      <p role="status" className="text-sm text-white/70">{status}</p>
    </> : <p role="status">{message || (playlist ? 'Party requests are closed.' : 'Loading party songs…')}</p>}
  </section>
}
