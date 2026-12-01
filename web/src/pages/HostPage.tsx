import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Shell } from '../ui/Shell'
import { useKaraokeActions, useKaraokeState, useRealtimePresence } from '../state/store'
import { getNowPlaying, getHighScore, getQueueSong } from '../state/reducer'
import { THEMES } from '../theme/themes'
import type { KaraokeAction, KaraokeState } from '../state/types'
import { SongCatalog } from '../catalog/SongCatalog'
import { getDeviceId } from '../app/useDeviceIdentity'

const HOST_EMAIL = 'freek@freekbos.de'

async function getAuthedUserEmail(): Promise<string | null> {
  try {
    const res = await fetch('/.auth/me', { credentials: 'include' })
    if (!res.ok) return null
    const data = (await res.json()) as { clientPrincipal?: { userDetails?: string } }
    return data.clientPrincipal?.userDetails ?? null
  } catch {
    return null
  }
}

export function HostPage() {
  useEffect(() => {
    document.title = 'Karaoke (host)'
  }, [])

  const state = useKaraokeState()
  const { dispatch } = useKaraokeActions()
  const [partyError, setPartyError] = useState('')

  const sendAction = useCallback(async (action: KaraokeAction) => {
    setPartyError(await dispatch(action) ? '' : action.type === 'playback.startNext' || action.type === 'playback.startEntry'
      ? 'Couldn’t start playback. Make sure the song is still queued and Karaoke Stage is running.'
      : 'Couldn’t apply the change. Please try again.')
  }, [dispatch])

  const nowPlaying = useMemo(() => getNowPlaying(state), [state])
  const highScore = useMemo(() => getHighScore(state), [state])

  return (
    <Shell title="Karaoke • Host">
      <HostGate>
        <section className="grid gap-4 md:grid-cols-2">
          <div className="rounded-2xl border border-white/10 bg-white/5 p-5">
            <div className="text-xs uppercase tracking-widest text-white/50">Controls</div>
            <div className="mt-3 flex flex-wrap gap-2">
              <button
                className="rounded-xl bg-emerald-400 px-4 py-2 font-semibold text-black disabled:opacity-40"
                onClick={() => void sendAction({ type: 'playback.startNext' })}
                disabled={state.isPlaying || !state.queue.some((q) => q.status === 'queued')}
              >
                Start next
              </button>
              <button
                className="rounded-xl bg-rose-400 px-4 py-2 font-semibold text-black disabled:opacity-40"
                onClick={() => void sendAction({ type: 'playback.stop' })}
                disabled={!state.isPlaying}
              >
                Stop
              </button>
              <button
                className="rounded-xl border border-white/10 bg-black/30 px-4 py-2 text-white/80 hover:bg-black/40"
                onClick={() => void sendAction({ type: 'party.reset' })}
              >
                Reset party
              </button>
            </div>

            <div className="mt-4 flex flex-wrap items-center gap-3 rounded-xl bg-black/30 p-3">
              <div className="text-xs uppercase tracking-widest text-white/50">Theme</div>
              <select
                className="rounded-lg border border-white/10 bg-black/40 px-3 py-2 text-sm text-white/90"
                value={state.themeId}
                onChange={(e) => void sendAction({ type: 'theme.set', themeId: e.target.value })}
              >
                {THEMES.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="mt-4 rounded-xl bg-black/30 p-3">
              <div className="text-xs uppercase tracking-widest text-white/50">Now Playing</div>
              {nowPlaying.song ? (
                <div className="mt-2">
                  <div className="font-semibold">{nowPlaying.song.artist} — {nowPlaying.song.title}</div>
                  <div className="text-sm text-white/60">Singer: {nowPlaying.entry?.singerName}</div>
                  <div className="mt-2 text-sm">
                    Score: <span className="font-extrabold">{state.score}</span> (High: {highScore})
                  </div>
                </div>
              ) : (
                <div className="mt-2 text-white/60">Nothing playing.</div>
              )}
            </div>

            {partyError && <p role="alert" className="mt-4 text-sm text-rose-300">{partyError}</p>}
          </div>

          <ActivePeopleCard />

          <HostQueue state={state} sendAction={sendAction} />
          <HostSongCatalog />
          <HostHistory state={state} />
        </section>
      </HostGate>
    </Shell>
  )
}

const queueButton = 'min-h-10 rounded-lg border border-white/10 bg-black/30 px-2 text-xs font-semibold text-white/80 hover:bg-black/40 disabled:opacity-40'

function HostQueue({ state, sendAction }: { state: KaraokeState; sendAction: (action: KaraokeAction) => Promise<void> }) {
  const queue = state.queue.filter(entry => entry.status === 'queued')
  const [draggedId, setDraggedId] = useState<string>()
  const [targetId, setTargetId] = useState<string>()
  const pointer = useRef<{ id: number; x: number; y: number }>(null)
  const from = queue.findIndex(entry => entry.id === draggedId)
  const targetAt = (x: number, y: number) => document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-host-queue-entry]')?.dataset.hostQueueEntry

  useEffect(() => {
    if (!draggedId) return
    const entryId = draggedId
    const clearDrag = () => {
      pointer.current = null
      setDraggedId(undefined)
      setTargetId(undefined)
    }
    const move = (event: PointerEvent) => {
      if (event.pointerId !== pointer.current?.id) return
      pointer.current = { id: event.pointerId, x: event.clientX, y: event.clientY }
      setTargetId(targetAt(event.clientX, event.clientY))
    }
    const drop = (event: PointerEvent) => {
      if (event.pointerId !== pointer.current?.id) return
      const targetEntryId = targetAt(event.clientX, event.clientY)
      clearDrag()
      if (targetEntryId && targetEntryId !== entryId) void sendAction({ type: 'queue.reorder', entryId, targetEntryId })
    }
    const cancel = (event: PointerEvent) => {
      if (event.pointerId === pointer.current?.id) clearDrag()
    }
    let frame: number
    const scroll = () => {
      const position = pointer.current
      if (position) {
        const edge = 56
        const distance = position.y < edge ? position.y - edge : Math.max(0, position.y - (window.innerHeight - edge))
        if (distance) {
          window.scrollBy(0, Math.sign(distance) * Math.min(20, Math.ceil(Math.abs(distance) / 4)))
          setTargetId(targetAt(position.x, position.y))
        }
      }
      frame = window.requestAnimationFrame(scroll)
    }
    frame = window.requestAnimationFrame(scroll)
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', drop)
    window.addEventListener('pointercancel', cancel)
    window.addEventListener('blur', clearDrag)
    return () => {
      window.cancelAnimationFrame(frame)
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', drop)
      window.removeEventListener('pointercancel', cancel)
      window.removeEventListener('blur', clearDrag)
    }
  }, [draggedId, sendAction])

  return (
    <section aria-labelledby="host-queue-title" className="min-w-0 rounded-2xl border border-white/10 bg-white/5 p-5">
      <h2 id="host-queue-title" className="text-xs uppercase tracking-widest text-white/50">Queue</h2>
      {queue.length === 0 ? <p className="mt-3 text-white/60">Queue is empty.</p> : (
        <ol className="mt-3 space-y-2">
          {queue.map((entry, index) => {
            const song = getQueueSong(state, entry)
            const label = song ? `${song.artist} — ${song.title}` : 'Unknown song'
            const targeted = from >= 0 && from !== index && targetId === entry.id
            return (
              <li key={entry.id} data-host-queue-entry={entry.id} className={`relative flex flex-wrap items-center gap-2 rounded-xl border border-white/10 bg-black/30 p-3 ${draggedId === entry.id ? 'opacity-60' : ''}`}>
                {targeted && <span aria-hidden="true" className={`pointer-events-none absolute inset-x-1 h-1 rounded bg-[var(--accent-a)] ${index < from ? '-top-1' : '-bottom-1'}`} />}
                <button
                  type="button"
                  aria-label={`Drag to reorder ${label}`}
                  title="Drag to reorder; use the arrow buttons with a keyboard"
                  disabled={queue.length < 2}
                  className={`${queueButton} touch-none select-none cursor-grab active:cursor-grabbing`}
                  onPointerDown={event => {
                    if (!event.isPrimary || event.button !== 0 || pointer.current) return
                    pointer.current = { id: event.pointerId, x: event.clientX, y: event.clientY }
                    setDraggedId(entry.id)
                  }}
                >
                  ⠿
                </button>
                <div className="min-w-0 flex-1 basis-32">
                  <div className="truncate font-semibold">{entry.singerName}</div>
                  <div className="truncate text-xs text-white/60">{label}</div>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <button type="button" className="min-h-10 rounded-lg bg-emerald-400 px-2 text-xs font-semibold text-black hover:bg-emerald-300 disabled:opacity-40" aria-label={`Play ${label}`} disabled={!song} onClick={() => void sendAction({ type: 'playback.startEntry', entryId: entry.id })}>▶ Play</button>
                  <button type="button" className={`${queueButton} aria-pressed:bg-[var(--accent-a)] aria-pressed:text-black`} aria-pressed={Boolean(entry.readyToken)} disabled={!(entry.canNotify ?? entry.singerDeviceId)} onClick={() => void sendAction({ type: 'queue.ready', entryId: entry.id, ready: !entry.readyToken })}>Get Ready</button>
                  <button type="button" className={queueButton} aria-label={`Move ${label} up`} disabled={index === 0} onClick={() => void sendAction({ type: 'queue.move', entryId: entry.id, direction: 'up' })}>↑</button>
                  <button type="button" className={queueButton} aria-label={`Move ${label} down`} disabled={index === queue.length - 1} onClick={() => void sendAction({ type: 'queue.move', entryId: entry.id, direction: 'down' })}>↓</button>
                  <button type="button" className={queueButton} aria-label={`Remove ${label}`} onClick={() => void sendAction({ type: 'queue.remove', entryId: entry.id })}>✕</button>
                </div>
              </li>
            )
          })}
        </ol>
      )}
    </section>
  )
}

function HostHistory({ state }: { state: KaraokeState }) {
  return (
    <section aria-labelledby="host-history-title" className="min-w-0 rounded-2xl border border-white/10 bg-white/5 p-5 md:col-span-2">
      <h2 id="host-history-title" className="text-xs uppercase tracking-widest text-white/50">History</h2>
      {state.history.length ? (
        <ol className="mt-3 space-y-2">
          {state.history.map(entry => {
            const song = getQueueSong(state, entry)
            return (
              <li key={entry.id} className="flex flex-wrap justify-between gap-2 rounded-xl border border-white/10 bg-black/30 p-3">
                <div className="min-w-0 break-words">
                  <div className="font-semibold">{entry.singerName}</div>
                  <div className="text-sm text-white/60">{song ? `${song.artist} — ${song.title}` : 'Unknown song'}</div>
                </div>
                <div className="text-sm text-white/70">{entry.stopped ? 'Stopped' : 'Finished'}{entry.score !== undefined && ` · ${entry.score} pts`}</div>
              </li>
            )
          })}
        </ol>
      ) : <p className="mt-3 text-white/60">No songs played yet.</p>}
    </section>
  )
}

function HostSongCatalog() {
  const { catalog } = useKaraokeState()
  const { dispatch } = useKaraokeActions()
  const [name, setName] = useState('')
  const [pending, setPending] = useState(false)
  const [failed, setFailed] = useState(false)
  async function enqueue(songId: string) {
    if (pending || !name.trim()) return
    setPending(true)
    setFailed(false)
    setFailed(!(await dispatch({ type: 'queue.enqueue', songId, singerName: name.trim(), deviceId: getDeviceId() })))
    setPending(false)
  }
  return (
    <SongCatalog songs={catalog} onQueue={songId => void enqueue(songId)} queueDisabled={pending || !name.trim()} queueError={failed ? 'Couldn’t queue the song. Please try again.' : undefined}>
      <label className="mt-3 block text-sm text-white/75">
        Singer name
        <input value={name} onChange={event => setName(event.target.value)} maxLength={80} className="mt-1 min-h-11 w-full rounded-xl border border-white/15 bg-black/30 px-3 py-2 text-base" />
      </label>
    </SongCatalog>
  )
}

function ActivePeopleCard() {
  const realtime = useRealtimePresence()
  const [legacyPeople, setPeople] = useState<{ deviceId: string; displayName: string; expiresAt: number }[]>([])
  const [legacyStatus, setStatus] = useState<'loading' | 'ok' | 'error'>('loading')
  const people = realtime.status === 'legacy' ? legacyPeople : realtime.people
  const status = realtime.status === 'legacy' ? legacyStatus : realtime.status === 'live' ? 'ok' : realtime.status === 'connecting' ? 'loading' : 'error'

  useEffect(() => {
    if (realtime.status !== 'legacy') return
    let cancelled = false

    const tick = async () => {
      try {
        const requestedAt = performance.now()
        const res = await fetch('/api/presence/active', { credentials: 'include' })
        if (!res.ok) throw new Error(String(res.status))
        const data = (await res.json()) as { now: number; sinceSeconds: number; people?: { deviceId: string; displayName: string; lastSeenEpoch: number }[] }
        if (cancelled) return
        const receivedAt = performance.now()
        setPeople((data.people ?? [])
          .map(person => ({ ...person, expiresAt: requestedAt + person.lastSeenEpoch - data.now + data.sinceSeconds * 1000 }))
          .filter(person => person.deviceId && person.expiresAt > receivedAt))
        setStatus('ok')
      } catch {
        if (cancelled) return
        setStatus('error')
      }
    }

    void tick()
    const t = window.setInterval(tick, 3000)

    return () => {
      cancelled = true
      window.clearInterval(t)
    }
  }, [realtime.status])

  useEffect(() => {
    if (realtime.status !== 'legacy' || !legacyPeople.length) return
    const nextExpiry = Math.min(...legacyPeople.map(person => person.expiresAt))
    const timer = window.setTimeout(() => {
      const cutoff = performance.now()
      setPeople(current => current.filter(person => person.expiresAt > cutoff))
    }, Math.max(1, Math.ceil(nextExpiry - performance.now())))
    return () => window.clearTimeout(timer)
  }, [legacyPeople, realtime.status])

  return (
    <div className="rounded-2xl border border-white/10 bg-white/5 p-5">
      <div className="flex items-center justify-between">
        <div className="text-xs uppercase tracking-widest text-white/50">Party people</div>
        <div className="text-xs text-white/60">
          {status === 'ok' ? `${people.length} online` : status === 'loading' ? 'Loading…' : 'Offline'}
        </div>
      </div>

      <div className="mt-3 space-y-2">
        {people.length ? (
          people.map((p) => (
            <div key={p.deviceId} className="flex items-center justify-between rounded-xl border border-white/10 bg-black/30 px-3 py-2">
              <div className="min-w-0 truncate font-semibold">{p.displayName || 'Unknown'}</div>
            </div>
          ))
        ) : (
          <div className="text-white/60">No artists connected yet.</div>
        )}
      </div>

      <div className="mt-3 text-xs text-white/40">Artists send a heartbeat every 3s and go offline after two missed heartbeats.</div>
    </div>
  )
}

function HostGate({ children }: { children: React.ReactNode }) {
  const [email, setEmail] = useState<string | null | undefined>(undefined)

  useEffect(() => {
    void (async () => {
      const userEmail = await getAuthedUserEmail()
      setEmail(userEmail)
    })()
  }, [])

  if (email === undefined) {
    return <div className="text-white/60">Checking host access…</div>
  }

  if (!email) {
    return (
      <div className="rounded-2xl border border-white/10 bg-white/5 p-5">
        <div className="text-lg font-semibold">Host access required</div>
        <div className="mt-2 text-white/60">You must sign in with Entra to use the Host page.</div>
        <a
          className="mt-4 inline-block rounded-xl bg-fuchsia-500 px-4 py-2 font-semibold text-black"
          href="/.auth/login/aad"
        >
          Sign in
        </a>
      </div>
    )
  }

  if (email.toLowerCase() !== HOST_EMAIL) {
    return (
      <div className="rounded-2xl border border-rose-400/30 bg-rose-500/10 p-5">
        <div className="text-lg font-semibold">Access denied</div>
        <div className="mt-2 text-white/70">Signed in as: {email}</div>
        <div className="mt-1 text-white/60">Only {HOST_EMAIL} is allowed.</div>
      </div>
    )
  }

  return <>{children}</>
}
