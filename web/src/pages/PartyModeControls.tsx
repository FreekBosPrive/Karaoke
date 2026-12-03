import { useCallback, useEffect, useState } from 'react'
import { uuid } from '../state/util'

type Mode = 'pre-party' | 'karaoke' | 'after-party'
type OptionalMode = Exclude<Mode, 'karaoke'>
type PartyMusicState = { mode: Mode; enabledModes: Record<OptionalMode, boolean>; playlistId: string | null; spotifyTakeover: boolean; nowPlayingId: string | null; queue: { id: string; videoId: string }[] }
type PartyMusicResponse = { state: PartyMusicState; revision: number }
type Song = { videoId: string; title: string; artist: string }

const modes: { value: Mode; label: string }[] = [
  { value: 'pre-party', label: 'Pre-party' },
  { value: 'karaoke', label: 'Karaoke' },
  { value: 'after-party', label: 'After-party' },
]

export function PartyModeControls() {
  const [data, setData] = useState<PartyMusicResponse | null>(null)
  const [error, setError] = useState('')
  const [unavailable, setUnavailable] = useState(false)
  const [busy, setBusy] = useState(false)
  const [songs, setSongs] = useState<Song[]>([])
  const [search, setSearch] = useState('')
  const [catalogStatus, setCatalogStatus] = useState('')
  const playlist = data?.state.mode !== 'karaoke' ? data?.state.playlistId : null

  const refresh = useCallback(async (signal?: AbortSignal) => {
    try {
      const response = await fetch('/api/party-music', { credentials: 'include', cache: 'no-store', signal })
      if (!response.ok) throw new Error('Party mode service unavailable')
      const next = await response.json() as PartyMusicResponse
      if (!signal?.aborted) {
        setData(current => !current || next.revision >= current.revision ? next : current)
        setUnavailable(false)
      }
    } catch {
      if (!signal?.aborted) setUnavailable(true)
    }
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    const initial = window.setTimeout(() => void refresh(controller.signal), 0)
    const interval = window.setInterval(() => void refresh(controller.signal), 5000)
    return () => { controller.abort(); window.clearTimeout(initial); window.clearInterval(interval) }
  }, [refresh])

  useEffect(() => {
    if (playlist !== 'seventies') return
    const lifetime = new AbortController()
    const load = async () => {
      try {
        const signal = AbortSignal.any([lifetime.signal, AbortSignal.timeout(8000)])
        const response = await fetch('/api/party-music?view=songs&playlist=seventies', { cache: 'no-store', signal })
        if (!response.ok) throw new Error('Party song catalog unavailable')
        const { songs: next } = await response.json() as { songs: Song[] }
        if (!lifetime.signal.aborted) { setSongs(next); setCatalogStatus(next.length ? '' : 'No party songs have been imported yet.') }
      } catch {
        if (!lifetime.signal.aborted) setCatalogStatus('Couldn’t load party songs. Karaoke is unaffected.')
      }
    }
    void load()
    const timer = window.setInterval(() => void load(), 30_000)
    return () => { lifetime.abort(); window.clearInterval(timer) }
  }, [playlist])

  const send = async (action: object) => {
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
      setError('')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Party mode change failed')
    } finally {
      setBusy(false)
    }
  }

  return (
    <section aria-label="Event mode" className="rounded-2xl border border-white/10 bg-white/5 p-5 md:col-span-2">
      <h2 className="text-xs uppercase tracking-widest text-white/50">Event mode</h2>
      <div className="mt-3 flex flex-wrap gap-4">
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={data?.state.enabledModes?.['pre-party'] ?? false} disabled={!data || busy}
            onChange={event => void send({ type: 'mode.setEnabled', mode: 'pre-party', enabled: event.currentTarget.checked })} />
          Enable Pre-party
        </label>
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={data?.state.enabledModes?.['after-party'] ?? false} disabled={!data || busy}
            onChange={event => void send({ type: 'mode.setEnabled', mode: 'after-party', enabled: event.currentTarget.checked })} />
          Enable After-party
        </label>
      </div>
      <p className="mt-2 text-sm text-white/60">Turning off the active party mode returns to Karaoke. The karaoke queue and scores are unchanged.</p>
      <div className="mt-3 flex flex-wrap gap-2">
        {modes.map(mode => (
          <button key={mode.value} type="button"
            className={`rounded-xl border px-4 py-2 font-semibold disabled:opacity-40 ${data?.state.mode === mode.value ? 'border-emerald-400 bg-emerald-400 text-black' : 'border-white/10 bg-black/30 text-white'}`}
            aria-pressed={data?.state.mode === mode.value}
            disabled={!data || busy || (mode.value !== 'karaoke' && !data.state.enabledModes?.[mode.value])}
            onClick={() => void send({ type: 'mode.set', mode: mode.value })}>
            {mode.label}
          </button>
        ))}
      </div>
      {data && <p className="mt-2 text-sm text-white/60">Selected mode: {modes.find(mode => mode.value === data.state.mode)?.label}</p>}
      {data && data.state.mode !== 'karaoke' && (
        <div className="mt-3 space-y-3">
        <div className="flex flex-wrap gap-2">
          <button type="button" disabled={busy || playlist === 'seventies'} className="rounded-xl bg-black/30 px-4 py-2 disabled:opacity-40"
            onClick={() => void send({ type: 'playlist.select', playlistId: 'seventies' })}>Select 1970s playlist</button>
          <button type="button" disabled={busy || data.state.queue.length === 0 || data.state.spotifyTakeover || !!data.state.nowPlayingId}
            className="rounded-xl bg-emerald-400 px-4 py-2 font-semibold text-black disabled:opacity-40"
            onClick={() => void send({ type: 'playback.startNext' })}>Play party queue</button>
          <button type="button" disabled={busy || !data.state.nowPlayingId} className="rounded-xl bg-black/30 px-4 py-2 disabled:opacity-40"
            onClick={() => void send({ type: 'playback.stop' })}>Stop party video</button>
        </div>
        <button type="button" disabled={busy}
          className="rounded-xl border border-white/10 bg-black/30 px-4 py-2 text-white disabled:opacity-40"
          onClick={() => void send({ type: data.state.spotifyTakeover ? 'spotify.resume' : 'spotify.start' })}>
          {data.state.spotifyTakeover ? 'Resume party videos' : 'Spotify takeover'}
        </button>
        {playlist === 'seventies' && <>
          <label className="block">Search 1970s party songs
            <input type="search" value={search} onChange={event => setSearch(event.currentTarget.value)} className="ml-2 rounded-lg bg-black/40 px-2 py-1" />
          </label>
          {(catalogStatus || !songs.length) && <p role="status">{catalogStatus || 'Loading party songs…'}</p>}
          <ul className="max-h-56 space-y-1 overflow-y-auto">
            {songs.filter(song => `${song.artist} ${song.title}`.toLowerCase().includes(search.trim().toLowerCase())).map(song => <li key={song.videoId} className="flex items-center justify-between gap-2">
              <span>{song.artist} — {song.title}</span>
              <button type="button" disabled={busy || data.state.queue.some(entry => entry.videoId === song.videoId)} className="rounded-lg bg-white/10 px-3 py-1 disabled:opacity-40"
                onClick={() => void send({ type: 'queue.enqueue', entryId: uuid(), videoId: song.videoId })}>Queue</button>
            </li>)}
          </ul>
        </>}
        <p>Party queue: {data.state.queue.length}</p>
        <ol className="max-h-48 list-decimal overflow-y-auto pl-6">
          {data.state.queue.map(entry => {
            const song = songs.find(candidate => candidate.videoId === entry.videoId)
            return <li key={entry.id}>{entry.id === data.state.nowPlayingId && 'Playing: '}{song ? `${song.artist} — ${song.title}` : entry.videoId}</li>
          })}
        </ol>
        </div>
      )}
      {unavailable && <p role="status" className="mt-2 text-sm text-white/60">Party mode service unavailable. Karaoke controls are separate.</p>}
      {error && <p role="alert" className="mt-2 text-sm text-rose-300">{error}</p>}
    </section>
  )
}
