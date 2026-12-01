import { useEffect, useMemo, useRef, useState } from 'react'
import { Shell } from '../ui/Shell'
import { useDeviceIdentity } from '../app/useDeviceIdentity'
import { refreshCatalog, sendArtistHeartbeat, useKaraokeActions, useKaraokeState } from '../state/store'
import { getNowPlaying, getQueueSong } from '../state/reducer'
import { QUEUE_COOLDOWN_MS, REACTIONS } from '../state/types'
import { ReadyNotice } from '../ui/ReadyNotice'

export function ArtistPage() {
  useEffect(() => {
    document.title = 'Karaoke'
  }, [])

  const { identity, setDisplayName } = useDeviceIdentity()
  const state = useKaraokeState()
  const { dispatch } = useKaraokeActions()

  const [search, setSearch] = useState('')
  const [catalogStatus, setCatalogStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const [catalogLimit, setCatalogLimit] = useState(100)
  const [nameDraft, setNameDraft] = useState(identity.displayName)
  const [needsName, setNeedsName] = useState(!identity.displayName)
  const [queueLocks, setQueueLocks] = useState<ReadonlySet<string>>(new Set())
  const queueLocksRef = useRef(new Set<string>())
  const queueTimers = useRef(new Map<string, number>())
  const [queueError, setQueueError] = useState(false)
  const [dismissedNotice, setDismissedNotice] = useState<string>()

  useEffect(() => {
    let active = true
    void refreshCatalog().then(() => { if (active) setCatalogStatus('ready') }, () => { if (active) setCatalogStatus('error') })
    return () => { active = false }
  }, [])

  useEffect(() => {
    const timers = queueTimers.current
    return () => timers.forEach((timer) => window.clearTimeout(timer))
  }, [])

  useEffect(() => {
    setNeedsName(!identity.displayName)
    setNameDraft(identity.displayName)
  }, [identity.displayName])

  const nowPlaying = useMemo(() => getNowPlaying(state), [state])

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    if (!q) return state.catalog

    return state.catalog.filter((s) => `${s.artist} ${s.title}`.toLowerCase().includes(q))
  }, [search, state.catalog])

  const playingEntryId = state.isPlaying ? state.nowPlayingEntryId : null
  const readyEntry = state.queue.find((entry) => entry.status === 'queued' && entry.singerDeviceId === identity.deviceId && entry.readyToken && entry.readyToken !== dismissedNotice)
  const readyToken = readyEntry?.readyToken

  async function enqueue(songId: string) {
    if (!identity.displayName) {
      setNeedsName(true)
      return
    }
    if (queueLocksRef.current.has(songId)) return
    queueLocksRef.current.add(songId)
    setQueueLocks(new Set(queueLocksRef.current))
    setQueueError(false)

    const unlock = () => {
      queueLocksRef.current.delete(songId)
      queueTimers.current.delete(songId)
      setQueueLocks(new Set(queueLocksRef.current))
    }
    const added = await dispatch({ type: 'queue.enqueue', songId, singerName: identity.displayName, deviceId: identity.deviceId })
    if (added) queueTimers.current.set(songId, window.setTimeout(unlock, QUEUE_COOLDOWN_MS))
    else {
      unlock()
      setQueueError(true)
    }
  }

  async function dismissReady(entryId: string, readyToken: string) {
    setDismissedNotice(readyToken)
    if (!(await dispatch({ type: 'queue.dismissReady', entryId, readyToken, deviceId: identity.deviceId }))) {
      setDismissedNotice((current) => current === readyToken ? undefined : current)
    }
  }

  // Presence heartbeat (for the Host party people list)
  useEffect(() => {
    const tick = () =>
      sendArtistHeartbeat({ deviceId: identity.deviceId, displayName: identity.displayName })

    // immediate ping + then every 3s
    tick()
    const t = window.setInterval(tick, 3000)
    return () => window.clearInterval(t)
  }, [identity.deviceId, identity.displayName])

  return (
    <Shell title="Karaoke • Artists" showNav={false}>
      {readyEntry && readyToken && (
        <ReadyNotice
          key={readyToken}
          songTitle={getQueueSong(state, readyEntry)?.title}
          onDismiss={() => void dismissReady(readyEntry.id, readyToken)}
        />
      )}
      {needsName ? (
        <div className="mb-6 rounded-2xl border border-white/10 bg-white/5 p-5">
          <div className="text-sm text-white/70">Welcome! Pick a display name.</div>
          <div className="mt-3 flex gap-2">
            <input
              className="w-full rounded-xl border border-white/10 bg-black/30 px-3 py-2"
              placeholder="Your name"
              value={nameDraft}
              onChange={(e) => setNameDraft(e.target.value)}
            />
            <button
              className="rounded-xl bg-fuchsia-500 px-4 py-2 font-semibold text-black"
              onClick={() => {
                const next = nameDraft.trim()
                if (!next) return
                setDisplayName(next)
                setNeedsName(false)
              }}
            >
              Save
            </button>
          </div>
        </div>
      ) : (
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/10 bg-white/5 p-5">
          <div>
            <div className="text-xs uppercase tracking-widest text-white/50">You</div>
            <div className="text-xl font-semibold">{identity.displayName}</div>
          </div>
          <button
            className="rounded-xl border border-white/10 bg-black/30 px-3 py-2 text-sm text-white/80 hover:bg-black/40"
            onClick={() => setNeedsName(true)}
          >
            Change name
          </button>
        </div>
      )}

      <section className="grid gap-4 md:grid-cols-2">
        <div className="rounded-2xl border border-white/10 bg-white/5 p-5">
          <div className="text-xs uppercase tracking-widest text-white/50">Now Playing</div>
          {nowPlaying.song ? (
            <div className="mt-2">
              <div className="text-lg font-semibold">
                {nowPlaying.song.artist} — {nowPlaying.song.title}
              </div>
              <div className="mt-1 text-sm text-white/60">Singer: {nowPlaying.entry?.singerName}</div>
            </div>
          ) : (
            <div className="mt-2 text-white/60">Nothing playing right now.</div>
          )}

          <div className="mt-4">
            <div className="text-xs uppercase tracking-widest text-white/50">React (scoring)</div>
            <div className="mt-2 flex flex-wrap gap-2">
              {REACTIONS.map((r) => (
                <button
                  key={r.key}
                  className={`rounded-xl border px-3 py-2 text-lg transition ${
                    playingEntryId
                      ? 'border-white/10 bg-black/30 hover:bg-black/40'
                      : 'cursor-not-allowed border-white/5 bg-black/10 opacity-40'
                  }`}
                  disabled={!playingEntryId}
                  onClick={() => {
                    if (!playingEntryId) return
                    void dispatch({ type: 'reaction.send', emoji: r.key, deviceId: identity.deviceId, entryId: playingEntryId })
                  }}
                >
                  <span className="mr-2">{r.emoji}</span>
                  <span className="text-xs text-white/60">{r.label}</span>
                </button>
              ))}
            </div>
            {!playingEntryId && <div className="mt-2 text-xs text-white/50">Reactions unlock only while playing.</div>}
          </div>
        </div>

        <div className="rounded-2xl border border-white/10 bg-white/5 p-5">
          <div className="text-xs uppercase tracking-widest text-white/50">Leaderboard</div>
          <div className="mt-2 space-y-2">
            {state.leaderboard.length ? (
              state.leaderboard.slice(0, 5).map((e, idx) => (
                <div key={e.id} className="flex items-center justify-between rounded-xl bg-black/30 px-3 py-2">
                  <div className="min-w-0">
                    <div className="truncate font-semibold">#{idx + 1} — {e.singerName}</div>
                    <div className="truncate text-xs text-white/60">{e.songTitle}</div>
                  </div>
                  <div className="ml-3 text-lg font-extrabold">{e.score}</div>
                </div>
              ))
            ) : (
              <div className="text-white/60">No scores yet.</div>
            )}
          </div>
        </div>
      </section>

      <section className="mt-6 grid gap-4 md:grid-cols-2">
        <div className="rounded-2xl border border-white/10 bg-white/5 p-5">
          <div className="text-xs uppercase tracking-widest text-white/50">Song catalog</div>
          <input
            className="mt-3 w-full rounded-xl border border-white/10 bg-black/30 px-3 py-2"
            placeholder="Search songs…"
            value={search}
            onChange={(e) => { setSearch(e.target.value); setCatalogLimit(100) }}
          />
          {queueError && <p role="alert" className="mt-2 text-sm text-rose-300">Couldn’t queue the song. Please try again.</p>}

          <div className="mt-3 max-h-[420px] space-y-2 overflow-auto pr-1">
            {catalogStatus === 'loading' && !state.catalog.length && <p role="status">Loading songs…</p>}
            {catalogStatus === 'error' && <button className="text-sm underline" onClick={() => {
              setCatalogStatus('loading')
              void refreshCatalog().then(() => setCatalogStatus('ready'), () => setCatalogStatus('error'))
            }}>Couldn’t load songs. Try again</button>}
            {catalogStatus === 'ready' && !filtered.length && <p role="status">{search.trim() ? 'No matching songs.' : 'No songs available yet.'}</p>}
            {filtered.slice(0, catalogLimit).map((song) => (
              <button
                key={song.id}
                className="flex w-full items-center justify-between gap-3 rounded-xl border border-white/10 bg-black/30 px-3 py-2 text-left hover:bg-black/40 disabled:opacity-60"
                disabled={queueLocks.has(song.id)}
                onClick={() => void enqueue(song.id)}
              >
                <div className="min-w-0">
                  <div className="truncate font-semibold">{song.title}</div>
                  <div className="truncate text-xs text-white/60">{song.artist}</div>
                </div>
                <span className="shrink-0 rounded-lg bg-[var(--accent-a)] px-3 py-1 text-sm font-semibold text-black">{queueLocks.has(song.id) ? 'Queued' : 'Queue'}</span>
              </button>
            ))}
            {filtered.length > catalogLimit && <button className="text-sm underline" onClick={() => setCatalogLimit(limit => limit + 100)}>Show more songs</button>}
          </div>
        </div>

        <div className="rounded-2xl border border-white/10 bg-white/5 p-5">
          <div className="text-xs uppercase tracking-widest text-white/50">Queue</div>
          <div className="mt-3 space-y-2">
            {state.queue.filter((q) => q.status === 'queued' || q.status === 'playing').length ? (
              state.queue
                .filter((q) => q.status === 'queued' || q.status === 'playing')
                .map((q) => {
                  const song = getQueueSong(state, q)
                  const isPlaying = q.status === 'playing'
                  return (
                    <div
                      key={q.id}
                      className={`rounded-xl border px-3 py-2 ${
                        isPlaying ? 'border-fuchsia-400/60 bg-fuchsia-500/10' : 'border-white/10 bg-black/30'
                      }`}
                    >
                      <div className="text-sm font-semibold">{q.singerName} {isPlaying ? '— NOW' : ''}</div>
                      <div className="text-xs text-white/60">{song ? `${song.artist} — ${song.title}` : 'Unknown song'}</div>
                    </div>
                  )
                })
            ) : (
              <div className="text-white/60">Queue is empty.</div>
            )}
          </div>
        </div>
      </section>
    </Shell>
  )
}
