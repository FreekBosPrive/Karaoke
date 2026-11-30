import { useEffect, useMemo, useState } from 'react'
import { Shell } from '../ui/Shell'
import { useKaraokeActions, useKaraokeState } from '../state/store'
import { getNowPlaying, getHighScore } from '../state/reducer'
import { THEMES } from '../theme/themes'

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
                onClick={() => dispatch({ type: 'playback.startNext' })}
                disabled={state.isPlaying || !state.queue.some((q) => q.status === 'queued')}
              >
                Start next
              </button>
              <button
                className="rounded-xl bg-rose-400 px-4 py-2 font-semibold text-black disabled:opacity-40"
                onClick={() => dispatch({ type: 'playback.stop' })}
                disabled={!state.isPlaying}
              >
                Stop
              </button>
              <button
                className="rounded-xl border border-white/10 bg-black/30 px-4 py-2 text-white/80 hover:bg-black/40"
                onClick={() => dispatch({ type: 'party.reset' })}
              >
                Reset party
              </button>
            </div>

            <div className="mt-4 flex flex-wrap items-center gap-3 rounded-xl bg-black/30 p-3">
              <div className="text-xs uppercase tracking-widest text-white/50">Theme</div>
              <select
                className="rounded-lg border border-white/10 bg-black/40 px-3 py-2 text-sm text-white/90"
                value={state.themeId}
                onChange={(e) => dispatch({ type: 'theme.set', themeId: e.target.value })}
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

            <div className="mt-4 rounded-xl border border-dashed border-white/10 bg-black/20 p-3 text-sm text-white/60">
              This host UI is wired to a local cross-tab store for now. It will move to Azure Functions + Web PubSub.
            </div>
          </div>

          <div className="rounded-2xl border border-white/10 bg-white/5 p-5">
            <div className="text-xs uppercase tracking-widest text-white/50">Queue</div>
            <div className="mt-3 space-y-2">
              {state.queue.length ? (
                state.queue.map((q) => {
                  const song = state.catalog.find((s) => s.id === q.songId)
                  return (
                    <div key={q.id} className="rounded-xl border border-white/10 bg-black/30 p-3">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="truncate font-semibold">
                            {q.singerName}{' '}
                            <span className="text-xs text-white/50">({q.status})</span>
                          </div>
                          <div className="truncate text-xs text-white/60">
                            {song ? `${song.artist} — ${song.title}` : 'Unknown song'}
                          </div>
                        </div>
                        <div className="flex shrink-0 gap-2">
                          <button
                            className="rounded-lg border border-white/10 bg-black/30 px-2 py-1 text-xs text-white/70 hover:bg-black/40"
                            onClick={() => dispatch({ type: 'queue.move', entryId: q.id, direction: 'up' })}
                          >
                            ↑
                          </button>
                          <button
                            className="rounded-lg border border-white/10 bg-black/30 px-2 py-1 text-xs text-white/70 hover:bg-black/40"
                            onClick={() => dispatch({ type: 'queue.move', entryId: q.id, direction: 'down' })}
                          >
                            ↓
                          </button>
                          <button
                            className="rounded-lg border border-white/10 bg-black/30 px-2 py-1 text-xs text-white/70 hover:bg-black/40"
                            onClick={() => dispatch({ type: 'queue.remove', entryId: q.id })}
                          >
                            ✕
                          </button>
                        </div>
                      </div>
                    </div>
                  )
                })
              ) : (
                <div className="text-white/60">Queue is empty.</div>
              )}
            </div>
          </div>
        </section>
      </HostGate>
    </Shell>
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
