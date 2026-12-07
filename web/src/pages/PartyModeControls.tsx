import { useCallback, useEffect, useState } from 'react'
import { useOutletContext } from 'react-router-dom'
import type { Encore, OptionalMode, useHostParty } from '../app/useHostParty'
import { useKaraokeState } from '../state/store'
import { uuid } from '../state/util'
import { SortableQueue } from '../ui/SortableQueue'
import { SongProgress } from '../ui/SongProgress'
import { PartySongPopularity, type PartySong } from '../ui/PartySongPopularity'

function useHostPartyContext() {
  return useOutletContext<ReturnType<typeof useHostParty>>()
}

export function PartyModeControls({ mode }: { mode: OptionalMode }) {
  const { data, busy, unavailable, send } = useHostPartyContext()
  const { isPlaying: karaokePlaying, lastPerformance } = useKaraokeState()
  const lastPerformanceId = lastPerformance?.id
  const [songs, setSongs] = useState<PartySong[]>([])
  const [search, setSearch] = useState('')
  const [catalogStatus, setCatalogStatus] = useState('')
  const [encores, setEncores] = useState<Encore[]>([])
  const [encoreError, setEncoreError] = useState(false)
  const active = !unavailable && data?.state.mode === mode
  const controlsLocked = busy || !active
  const afterParty = active && mode === 'after-party'
  const playlist = data?.state.playlistId
  const queue = data?.state.queue ?? []
  const nowPlaying = queue.find(entry => entry.id === data?.state.nowPlayingId)
  const pending = queue.filter(entry => entry.id !== data?.state.nowPlayingId)
  const playbackId = data?.state.encore?.playbackId ?? data?.state.playbackId
  const songsById = new Map(songs.map(song => [song.videoId, song]))
  const songLabel = (videoId: string) => {
    const song = songsById.get(videoId) ?? data?.state.queue.find(entry => entry.videoId === videoId)?.song
    return song ? `${song.artist} — ${song.title}` : videoId
  }
  const reorder = useCallback(async (entryId: string, targetEntryId: string) => { await send({ type: 'queue.reorder', entryId, targetEntryId }) }, [send])

  useEffect(() => {
    if (playlist !== 'seventies') return
    const lifetime = new AbortController()
    const load = async () => {
      try {
        const signal = AbortSignal.any([lifetime.signal, AbortSignal.timeout(8000)])
        const response = await fetch('/api/party-music?view=songs&playlist=seventies', { cache: 'no-store', signal })
        if (!response.ok) throw new Error('Party song catalog unavailable')
        const { songs: next } = await response.json() as { songs: PartySong[] }
        if (!lifetime.signal.aborted) { setSongs(next); setCatalogStatus(next.length ? '' : 'No party songs have been imported yet.') }
      } catch {
        if (!lifetime.signal.aborted) setCatalogStatus('Couldn’t load party songs. Karaoke is unaffected.')
      }
    }
    void load()
    const timer = window.setInterval(() => void load(), 30_000)
    return () => { lifetime.abort(); window.clearInterval(timer) }
  }, [playlist])

  useEffect(() => {
    if (!afterParty || karaokePlaying) return
    const lifetime = new AbortController()
    const load = async () => {
      try {
        const signal = AbortSignal.any([lifetime.signal, AbortSignal.timeout(8000)])
        const response = await fetch('/api/party-music?view=encores', { cache: 'no-store', signal })
        if (!response.ok) throw new Error('Encore choices unavailable')
        const { encore } = await response.json() as { encore: Encore[] }
        if (!lifetime.signal.aborted) { setEncores(encore); setEncoreError(false) }
      } catch {
        if (!lifetime.signal.aborted) { setEncores([]); setEncoreError(true) }
      }
    }
    void load()
    const timer = window.setInterval(() => void load(), 15_000)
    return () => { lifetime.abort(); window.clearInterval(timer) }
  }, [afterParty, karaokePlaying, lastPerformanceId])

  return (
    <>
      {data && (
        <div className="space-y-4">
          <section aria-labelledby="party-queue-title" className="min-w-0 space-y-3 rounded-2xl border border-white/10 bg-white/5 p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 id="party-queue-title" className="text-lg font-semibold">Party queue <span className="text-sm font-normal text-white/60">({pending.length} upcoming)</span></h2>
              <div className="flex flex-wrap gap-2" role="group" aria-label="Party playback controls">
                <button type="button" disabled={controlsLocked || karaokePlaying || !!playbackId || !pending.length}
                  className="rounded-xl bg-emerald-400 px-4 py-2 font-semibold text-black disabled:opacity-40"
                  onClick={() => void send({ type: 'playback.startNext' })}>Play</button>
                <button type="button" disabled={controlsLocked || !playbackId} className="rounded-xl bg-black/30 px-4 py-2 disabled:opacity-40"
                  onClick={() => void send({ type: 'playback.stop' })}>Stop</button>
                <button type="button" disabled={controlsLocked || karaokePlaying || !playbackId || !pending.length} className="rounded-xl bg-black/30 px-4 py-2 disabled:opacity-40"
                  onClick={() => { if (playbackId) void send({ type: 'playback.skip', playbackId }) }}>Skip</button>
              </div>
            </div>
            {nowPlaying && playbackId && <div className="rounded-lg bg-emerald-400/10 px-3 py-2">
              <p><strong>Playing:</strong> {songLabel(nowPlaying.videoId)}{' '}<PartySongPopularity stars={songsById.get(nowPlaying.videoId)?.popularityStars} /></p>
              <SongProgress entryId={playbackId} party />
            </div>}
            {pending.length === 0 ? <p className="text-white/60">No upcoming songs.</p> : (
              <SortableQueue aria-labelledby="party-queue-title" queue={pending} onReorder={reorder} disabled={controlsLocked}
                getLabel={entry => songLabel(entry.videoId)}
                renderRow={(entry, label) => <>
                  <div className="flex min-w-0 items-center gap-2">
                    <div className="min-w-0 flex-1 touch-none select-none cursor-grab">
                      <div className="truncate font-semibold">{label}</div>
                      <PartySongPopularity stars={songsById.get(entry.videoId)?.popularityStars} />
                      {entry.requestedBy && <div className="truncate text-xs text-white/60">Requested by {entry.requestedBy}</div>}
                    </div>
                    <button type="button" aria-label={`Remove ${label}`} disabled={controlsLocked} className="min-h-10 rounded-lg border border-white/10 bg-black/30 px-2 text-red-400 hover:text-red-300 disabled:opacity-40" onClick={() => {
                      if (window.confirm(`Remove ${label} from the party queue?`)) void send({ type: 'queue.remove', entryId: entry.id })
                    }}>
                      <svg aria-hidden="true" viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M4 7h16M9 7V4h6v3m3 0-1 13H7L6 7m4 4v5m4-5v5" />
                      </svg>
                    </button>
                  </div>
                  <button type="button" aria-label={`Play ${label}`} disabled={controlsLocked || karaokePlaying} className="min-h-10 rounded-lg bg-emerald-400 px-2 text-xs font-semibold text-black hover:bg-emerald-300 disabled:opacity-40"
                    onClick={() => void send({ type: 'playback.startEntry', entryId: entry.id })}>Play</button>
                </>} />
            )}
          </section>
          {afterParty && <section aria-label="After-party Stage" className="space-y-3 rounded-2xl border border-white/10 bg-white/5 p-5">
            <h3 className="font-semibold">After-party Stage</h3>
            <div className="flex flex-wrap gap-2">
              {([['leaderboard', 'Show leaderboard'], ['fullscreen', 'Full-screen leaderboard'], ['hide', 'Hide overlay']] as const).map(([kind, label]) =>
                <button key={kind} type="button" disabled={busy || karaokePlaying || !!data.state.encore} className="rounded-lg bg-white/10 px-3 py-1 disabled:opacity-40"
                  onClick={() => void send({ type: 'overlay.show', kind })}>{label}</button>)}
            </div>
            <label className="block">Seconds between automatic overlays
              <input key={data.state.overlayInterval} className="ml-2 w-24 rounded bg-black/40 px-2 py-1" type="number" min={15} max={600}
                defaultValue={data.state.overlayInterval ?? 120} disabled={busy} onBlur={event => {
                  const seconds = event.currentTarget.valueAsNumber
                  if (event.currentTarget.validity.valid && Number.isInteger(seconds) && seconds !== (data.state.overlayInterval ?? 120)) void send({ type: 'overlay.interval', seconds })
                  else event.currentTarget.value = String(data.state.overlayInterval ?? 120)
                }} />
            </label>
            <h3 className="font-semibold">Winner’s encore (unscored)</h3>
            {data.state.encore && <div>
              <p>Playing: {data.state.encore.singerName} — {data.state.encore.songTitle}</p>
              <SongProgress entryId={data.state.encore.playbackId} party />
            </div>}
            {encoreError && <p role="status">Encore choices unavailable; retrying.</p>}
            {!encoreError && encores.length === 0 && <p>No completed winner’s songs yet.</p>}
            <div className="flex flex-wrap gap-2">
              {encores.map(performance => <button key={performance.id} type="button" disabled={busy || karaokePlaying}
                className="rounded-lg bg-amber-300 px-3 py-1 text-black disabled:opacity-40"
                onClick={() => void send({ type: 'encore.start', performanceId: performance.id })}>{performance.singerName} — {performance.songTitle}</button>)}
            </div>
          </section>}
          <section aria-label="Online party song search" className="space-y-3 rounded-2xl border border-white/10 bg-white/5 p-5">
            <h2 className="text-lg font-semibold">Online party song search</h2>
            <form key={data.state.maxOnlineVideoSeconds} className="flex flex-wrap items-end gap-2" onSubmit={event => {
              event.preventDefault()
              void send({ type: 'search.setMaxVideoSeconds', seconds: Number(new FormData(event.currentTarget).get('seconds')) })
            }}>
              <label>Maximum video length (seconds)
                <input name="seconds" type="number" min={61} max={3600} step={1} required defaultValue={data.state.maxOnlineVideoSeconds ?? 300}
                  disabled={busy || unavailable} className="mt-1 block w-28 rounded-lg bg-black/40 px-3 py-2" />
              </label>
              <button type="submit" disabled={busy || unavailable} className="rounded-xl bg-black/30 px-4 py-2 disabled:opacity-40">Save limit</button>
            </form>
            <p className="text-sm text-white/70">300 seconds is 5 minutes. This limit applies to new online requests in Pre-party and After-party, not the catalog or the existing queue.</p>
          </section>
          <section aria-label="Party song catalog" className="space-y-3 rounded-2xl border border-white/10 bg-white/5 p-5">
          <h2 className="text-lg font-semibold">Party song catalog</h2>
          <button type="button" disabled={controlsLocked || playlist === 'seventies'} className="rounded-xl bg-black/30 px-4 py-2 disabled:opacity-40"
            onClick={() => void send({ type: 'playlist.select', playlistId: 'seventies' })}>Select 1970s playlist</button>
          {playlist === 'seventies' && <>
            <label className="block">Search 1970s party songs
              <input type="search" value={search} onChange={event => setSearch(event.currentTarget.value)} className="ml-2 rounded-lg bg-black/40 px-2 py-1" />
            </label>
            {(catalogStatus || !songs.length) && <p role="status">{catalogStatus || 'Loading party songs…'}</p>}
            <ul className="max-h-56 space-y-1 overflow-y-auto">
              {songs.filter(song => `${song.artist} ${song.title}`.toLowerCase().includes(search.trim().toLowerCase())).map(song => <li key={song.videoId} className="flex items-center justify-between gap-2">
                <span>{song.artist} — {song.title}</span>
                <button type="button" disabled={controlsLocked || data.state.queue.some(entry => entry.videoId === song.videoId)} className="rounded-lg bg-white/10 px-3 py-1 disabled:opacity-40"
                  onClick={() => void send({ type: 'queue.enqueue', entryId: uuid(), videoId: song.videoId })}>Queue</button>
              </li>)}
            </ul>
          </>}
          </section>
        </div>
      )}
    </>
  )
}
