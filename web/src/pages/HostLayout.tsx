import { useEffect, useState } from 'react'
import { NavLink, Outlet, useLocation } from 'react-router-dom'
import { Shell } from '../ui/Shell'
import { HostGate } from './HostPage'
import { useHostParty, type Mode } from '../app/useHostParty'
import { useScheduleTime, type KaraokeSchedule } from '../app/useScheduleTime'
import { KaraokeCountdown } from '../ui/KaraokeCountdown'
import { useKaraokeState } from '../state/store'

const pages = [
  { mode: 'pre-party', label: 'Pre-party', path: '/host/pre-party' },
  { mode: 'karaoke', label: 'Karaoke', path: '/host' },
  { mode: 'after-party', label: 'After-party', path: '/host/after-party' },
] as const

export function HostLayout() {
  const { pathname } = useLocation()

  useEffect(() => {
    const label = pages.find(page => page.path === pathname.replace(/\/$/, ''))?.label
    document.title = `Karaoke (host)${label === 'Karaoke' ? '' : ` — ${label ?? 'Audio'}`}`
  }, [pathname])

  return (
    <Shell title="Karaoke • Host" showNav={false}>
      <HostGate><HostNavigation /></HostGate>
    </Shell>
  )
}

function HostNavigation() {
  const party = useHostParty()
  const { data, error, unavailable, busy, send } = party
  const { isPlaying } = useKaraokeState()
  const { pathname } = useLocation()
  const [switching, setSwitching] = useState<Mode | null>(null)
  const liveMode = unavailable ? undefined : data?.state.mode
  const livePage = pages.find(page => page.mode === liveMode)
  const currentPage = pages.find(page => page.path === pathname.replace(/\/$/, ''))
  const currentIsLive = currentPage !== undefined && currentPage.mode === liveMode
  const optionalMode = currentPage?.mode === 'karaoke' ? undefined : currentPage?.mode
  const blockedReason = !livePage ? undefined : optionalMode && !data?.state.enabledModes?.[optionalMode]
    ? 'Enable this mode below before going live.'
    : optionalMode && !currentIsLive && isPlaying ? 'Finish the Karaoke song before going live with this mode.' : undefined

  async function goLive(mode: Mode) {
    setSwitching(mode)
    try {
      await send({ type: 'mode.set', mode })
    } finally {
      setSwitching(null)
    }
  }

  return (
    <>
      <section aria-label="Host navigation and live controls" className="mb-5 space-y-3 rounded-2xl border border-white/10 bg-white/5 p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p role="status" className="text-sm font-semibold text-white/80">{unavailable ? 'Live status unavailable' : livePage ? `On stage: ${livePage.label}` : 'Checking live status…'}</p>
          <NavLink to="/host/audio" className="rounded-lg border border-white/10 bg-black/30 px-3 py-2 text-sm text-white/80 hover:text-white">Audio settings</NavLink>
        </div>
        <nav aria-label="Host pages" className="grid grid-cols-3 gap-2">
          {pages.map(page => (
            <NavLink key={page.mode} to={page.path} end className={({ isActive }) =>
              `rounded-xl border px-2 py-2 text-center text-sm font-semibold hover:border-white/50 sm:px-4 sm:text-base ${isActive ? 'border-white/50 bg-white/15 text-white' : 'border-white/15 bg-black/30 text-white/80'}`}>
              {page.label}
              {page.mode === liveMode && <span className="block text-xs text-emerald-200">● On stage</span>}
            </NavLink>
          ))}
        </nav>
        {currentPage && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-3">
            <div>
              <h1 className="text-xl font-semibold">{currentPage.label}</h1>
              <p id="host-live-help" className="text-sm text-white/70">{blockedReason ?? (currentIsLive ? 'This mode is live for guests and the stage.' : unavailable ? 'You can browse while the mode service is unavailable.' : 'Browsing this page does not change the live mode.')}</p>
            </div>
            <button type="button" aria-label={currentIsLive ? `${currentPage.label} is live` : `Live: ${currentPage.label}`} aria-describedby="host-live-help"
              disabled={currentIsLive || !liveMode || Boolean(blockedReason) || busy || switching !== null}
              onClick={() => void goLive(currentPage.mode)}
              className={`min-h-11 rounded-xl border px-5 py-2 font-semibold ${currentIsLive ? 'border-emerald-300 bg-emerald-300/15 text-emerald-100' : 'border-transparent bg-emerald-400 text-black hover:enabled:bg-emerald-300 disabled:opacity-40'}`}>
              {switching === currentPage.mode ? 'Switching…' : currentIsLive ? '● Live' : 'Live'}
            </button>
          </div>
        )}
        <details className="text-sm text-white/80">
          <summary className="w-fit cursor-pointer">Enable or disable party modes</summary>
          <div className="mt-2 flex flex-wrap gap-x-5 gap-y-2">
            {pages.filter(page => page.mode !== 'karaoke').map(({ mode, label }) => (
              <label key={mode} className="flex items-center gap-2">
                <input type="checkbox" checked={data?.state.enabledModes?.[mode] === true} disabled={!liveMode || busy || switching !== null}
                  onChange={event => void send({ type: 'mode.setEnabled', mode, enabled: event.currentTarget.checked })} />
                {label}
              </label>
            ))}
          </div>
          <p className="mt-2 text-white/60">Enabling a mode makes it selectable. Disabling the live party mode switches the event to Karaoke.</p>
        </details>
        {error && <p role="alert" className="text-sm text-rose-300">{error}</p>}
      </section>
      {data && <ScheduleControls key={JSON.stringify(data.state.schedule ?? null)} schedule={data.state.schedule} busy={busy || unavailable} send={send} />}
      <AddYouTubeVideo />
      <Outlet context={party} />
    </>
  )
}

function dateTimeInput(value?: number) {
  if (value === undefined) return ''
  const date = new Date(value)
  return new Date(value - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16)
}

function ScheduleControls({ schedule, busy, send }: {
  schedule?: KaraokeSchedule | null; busy: boolean; send: ReturnType<typeof useHostParty>['send']
}) {
  const [start, setStart] = useState(dateTimeInput(schedule?.startsAt))
  const [end, setEnd] = useState(dateTimeInput(schedule?.endsAt))
  const [error, setError] = useState('')
  const { isPlaying } = useKaraokeState()
  const now = useScheduleTime(schedule)
  const field = 'mt-1 block w-full min-w-0 rounded-lg border border-white/15 bg-black/40 p-2'
  return <details className="mb-5 rounded-2xl border border-white/10 bg-white/5 p-4">
    <summary className="cursor-pointer font-semibold">Karaoke schedule</summary>
    <div className="mt-3"><KaraokeCountdown schedule={schedule} now={now} playing={isPlaying} /></div>
    <form className="grid gap-3 sm:grid-cols-2" onSubmit={event => {
      event.preventDefault()
      const startsAt = new Date(start).getTime()
      const endsAt = new Date(end).getTime()
      if (!Number.isFinite(startsAt) || !Number.isFinite(endsAt) || endsAt <= startsAt) {
        setError('Choose an end time after the start time.')
        return
      }
      setError('')
      void send({ type: 'schedule.set', schedule: { startsAt, endsAt } })
    }}>
      <label>Starts<input required type="datetime-local" value={start} onChange={event => setStart(event.target.value)} className={field} /></label>
      <label>Ends<input required type="datetime-local" value={end} onChange={event => setEnd(event.target.value)} className={field} /></label>
      <p className="text-sm text-white/65 sm:col-span-2">{Intl.DateTimeFormat().resolvedOptions().timeZone}</p>
      {error && <p role="alert" className="text-rose-300 sm:col-span-2">{error}</p>}
      <div className="flex flex-wrap gap-2 sm:col-span-2">
        <button disabled={busy} className="rounded-lg bg-emerald-400 px-4 py-2 font-semibold text-black disabled:opacity-40">Save schedule</button>
        {schedule && <button type="button" disabled={busy} className="rounded-lg border border-white/20 px-4 py-2 disabled:opacity-40"
          onClick={() => void send({ type: 'schedule.set', schedule: null })}>Clear schedule</button>}
      </div>
    </form>
  </details>
}

function AddYouTubeVideo() {
  const [url, setUrl] = useState('')
  const [title, setTitle] = useState('')
  const [artist, setArtist] = useState('')
  const [destination, setDestination] = useState('karaoke')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  async function lookup() {
    setBusy(true)
    setMessage('')
    try {
      const response = await fetch('/api/catalog?view=video&url=' + encodeURIComponent(url), { credentials: 'include', cache: 'no-store' })
      if (!response.ok) throw new Error('Could not read YouTube metadata.')
      const data = await response.json() as { title?: string; artist?: string }
      if (data.title) setTitle(data.title.slice(0, 200))
      if (data.artist) setArtist(data.artist.slice(0, 200))
      if (!data.title) setMessage('Metadata unavailable. Enter title and artist manually.')
      else setMessage('Title and channel loaded. Check the artist before saving.')
    } catch { setMessage('Metadata unavailable. Enter title and artist manually.') }
    finally { setBusy(false) }
  }
  async function add(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setBusy(true)
    setMessage('')
    try {
      const response = await fetch('/api/catalog', {
        method: 'POST', credentials: 'include', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ url, title, artist, destination }),
      })
      if (!response.ok) {
        const body = await response.json() as { error?: string }
        throw new Error(body.error === 'already_exists' ? 'Video already exists in this catalog.' : 'Could not add video. Check the URL and fields.')
      }
      setMessage('Video added. Artist pages will refresh automatically.')
      setUrl(''); setTitle(''); setArtist('')
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Could not add video.') }
    finally { setBusy(false) }
  }
  return <details className="mb-5 rounded-2xl border border-white/10 bg-white/5 p-4">
    <summary className="cursor-pointer font-semibold">Add YouTube video</summary>
    <form onSubmit={event => void add(event)} className="mt-3 grid gap-3">
      <label>YouTube URL<input type="url" required value={url} onChange={event => setUrl(event.target.value)} placeholder="https://www.youtube.com/watch?v=..." className="mt-1 w-full rounded-lg bg-black/40 p-2" /></label>
      <button type="button" disabled={busy || !url} onClick={() => void lookup()} className="rounded-lg border border-white/20 p-2 disabled:opacity-40">Auto-fill title and channel</button>
      <label>Title<input required maxLength={200} value={title} onChange={event => setTitle(event.target.value)} className="mt-1 w-full rounded-lg bg-black/40 p-2" /></label>
      <label>Artist<input required maxLength={200} value={artist} onChange={event => setArtist(event.target.value)} className="mt-1 w-full rounded-lg bg-black/40 p-2" /></label>
      <label>Catalog<select value={destination} onChange={event => setDestination(event.target.value)} className="mt-1 w-full rounded-lg bg-black/40 p-2"><option value="karaoke">Karaoke</option><option value="seventies">1970s party playlist</option></select></label>
      <button disabled={busy} className="rounded-lg bg-emerald-400 p-2 font-semibold text-black disabled:opacity-40">{busy ? 'Adding…' : 'Add video'}</button>
      {message && <p role="status">{message}</p>}
    </form>
  </details>
}
