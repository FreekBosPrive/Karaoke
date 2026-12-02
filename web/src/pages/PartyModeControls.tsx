import { useCallback, useEffect, useState } from 'react'

type Mode = 'pre-party' | 'karaoke' | 'after-party'
type PartyMusicState = { mode: Mode; playlistId: string | null; spotifyTakeover: boolean }
type PartyMusicResponse = { state: PartyMusicState; revision: number }

const modes: { value: Mode; label: string }[] = [
  { value: 'pre-party', label: 'Pre-party' },
  { value: 'karaoke', label: 'Karaoke' },
  { value: 'after-party', label: 'After-party' },
]

export function PartyModeControls() {
  const [data, setData] = useState<PartyMusicResponse | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const refresh = useCallback(async (signal?: AbortSignal) => {
    try {
      const response = await fetch('/api/party-music', { credentials: 'include', cache: 'no-store', signal })
      if (!response.ok) throw new Error('Party mode service unavailable')
      const next = await response.json() as PartyMusicResponse
      if (!signal?.aborted) { setData(next); setError('') }
    } catch (cause) {
      if (!signal?.aborted) setError(cause instanceof Error ? cause.message : 'Could not read party mode')
    }
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    void refresh(controller.signal)
    const interval = window.setInterval(() => void refresh(controller.signal), 5000)
    return () => { controller.abort(); window.clearInterval(interval) }
  }, [refresh])

  const send = async (action: object) => {
    setBusy(true)
    try {
      const response = await fetch('/api/party-music', {
        method: 'POST', credentials: 'include',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(action),
      })
      if (!response.ok) throw new Error('Party mode change rejected')
      setData(await response.json() as PartyMusicResponse)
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
      <div className="mt-3 flex flex-wrap gap-2">
        {modes.map(mode => (
          <button key={mode.value} type="button"
            className={`rounded-xl border px-4 py-2 font-semibold disabled:opacity-40 ${data?.state.mode === mode.value ? 'border-emerald-400 bg-emerald-400 text-black' : 'border-white/10 bg-black/30 text-white'}`}
            aria-pressed={data?.state.mode === mode.value}
            disabled={!data || busy}
            onClick={() => void send({ type: 'mode.set', mode: mode.value })}>
            {mode.label}
          </button>
        ))}
      </div>
      {data && <p className="mt-2 text-sm text-white/60">Selected mode: {modes.find(mode => mode.value === data.state.mode)?.label}</p>}
      {data && data.state.mode !== 'karaoke' && (
        <button type="button" disabled={busy}
          className="mt-3 rounded-xl border border-white/10 bg-black/30 px-4 py-2 text-white disabled:opacity-40"
          onClick={() => void send({ type: data.state.spotifyTakeover ? 'spotify.resume' : 'spotify.start' })}>
          {data.state.spotifyTakeover ? 'Resume party videos' : 'Spotify takeover'}
        </button>
      )}
      {error && <p role="alert" className="mt-2 text-sm text-rose-300">{error}</p>}
    </section>
  )
}
