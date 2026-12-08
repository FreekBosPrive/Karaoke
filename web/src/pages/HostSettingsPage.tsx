import { useState } from 'react'
import { useOutletContext } from 'react-router-dom'
import type { OptionalMode, useHostParty } from '../app/useHostParty'
import type { KaraokeSchedule } from '../app/useScheduleTime'
import { useKaraokeActions, useKaraokeState } from '../state/store'
import { THEMES } from '../theme/themes'
import { AudioMixer } from './HostAudioPage'

const optionalModes = [['pre-party', 'Pre-party'], ['after-party', 'After-party']] as const satisfies ReadonlyArray<readonly [OptionalMode, string]>
const panel = 'space-y-3 rounded-2xl border border-white/10 bg-white/5 p-5'
const button = 'rounded-lg border border-white/20 px-4 py-2 disabled:opacity-40'

export function HostSettingsPage() {
  const { data, busy, unavailable, send } = useOutletContext<ReturnType<typeof useHostParty>>()
  const { themeId } = useKaraokeState()
  const { dispatch } = useKaraokeActions()
  const [themeSaving, setThemeSaving] = useState(false)
  const [themeError, setThemeError] = useState(false)
  const [resetting, setResetting] = useState(false)
  const [resetMessage, setResetMessage] = useState('')
  const party = data?.state
  const locked = busy || unavailable || !party || resetting

  async function changeTheme(nextTheme: string) {
    setThemeSaving(true)
    setThemeError(false)
    try { setThemeError(!await dispatch({ type: 'theme.set', themeId: nextTheme })) }
    catch { setThemeError(true) }
    finally { setThemeSaving(false) }
  }

  async function resetEvent() {
    if (locked || !window.confirm('Start a completely new event? This clears karaoke scores, history, reactions and all queues, stops playback, and sends guests back to choose their name and fighter again. This cannot be undone.')) return
    setResetting(true)
    setResetMessage('')
    try {
      const cleared = await send({ type: 'party.reset' })
      if (!cleared || cleared.mode !== 'karaoke' || cleared.queue.length || cleared.nowPlayingId || cleared.encore) {
        setResetMessage('Could not reset party music. Nothing else was cleared. Please retry.')
        return
      }
      setResetMessage(await dispatch({ type: 'party.reset' })
        ? 'Party reset. Guests return to the welcome screen.'
        : 'Party music was reset, but karaoke reset failed. Please retry Reset party.')
    } catch { setResetMessage('Reset failed. Please retry.') }
    finally { setResetting(false) }
  }

  return (
    <div className="max-w-2xl space-y-4">
      <h1 className="text-xl font-semibold">Settings</h1>
      <section className={panel} aria-labelledby="host-event-settings">
        <h2 id="host-event-settings" className="text-lg font-semibold">Event setup</h2>
        <label className="flex flex-wrap items-center gap-3">
          Theme
          <select className="rounded-lg border border-white/10 bg-black/40 px-3 py-2 text-sm" value={themeId}
            disabled={themeSaving || resetting} onChange={event => void changeTheme(event.target.value)}>
            {THEMES.map(theme => <option key={theme.id} value={theme.id}>{theme.name}</option>)}
          </select>
        </label>
        {themeError && <p role="alert" className="text-sm text-rose-300">Couldn’t change the theme. Please try again.</p>}
        <fieldset disabled={locked} className="rounded-xl bg-black/30 p-3">
          <legend className="font-semibold">Enable or disable party modes</legend>
          <div className="flex flex-wrap gap-4">
            {optionalModes.map(([mode, label]) => <label key={mode} className="flex items-center gap-2">
              <input type="checkbox" checked={party?.enabledModes?.[mode] === true}
                onChange={event => void send({ type: 'mode.setEnabled', mode, enabled: event.currentTarget.checked })} />
              {label}
            </label>)}
          </div>
          <p className="mt-2 text-sm text-white/70">Enabling a mode does not take it live. Disabling the live party mode switches the event to Karaoke.</p>
        </fieldset>
        {party ? <ScheduleControls key={JSON.stringify(party.schedule ?? null)} schedule={party.schedule} busy={locked} send={send} />
          : <p role="status" className="text-sm text-white/70">{unavailable ? 'Party settings are unavailable.' : 'Loading party settings…'}</p>}
      </section>

      {party && <section className={panel} aria-labelledby="host-party-music-settings">
        <h2 id="host-party-music-settings" className="text-lg font-semibold">Party music</h2>
        <p className="text-sm text-white/70">Playlist and online request settings apply to Pre-party and After-party, not Karaoke.</p>
        <button type="button" disabled={locked || party.playlistId === 'seventies'} className={button}
          onClick={() => {
            if ((party.queue.length || party.encore) && !window.confirm('Changing the party playlist clears the party queue and stops party playback. Continue?')) return
            void send({ type: 'playlist.select', playlistId: 'seventies' })
          }}>{party.playlistId === 'seventies' ? '1970s playlist selected' : 'Select 1970s playlist'}</button>
        <form key={party.maxOnlineVideoSeconds} className="flex flex-wrap items-end gap-2" onSubmit={event => {
          event.preventDefault()
          void send({ type: 'search.setMaxVideoSeconds', seconds: Number(new FormData(event.currentTarget).get('seconds')) })
        }}>
          <label>Maximum online video length (seconds)
            <input name="seconds" type="number" min={61} max={3600} step={1} required defaultValue={party.maxOnlineVideoSeconds ?? 300}
              disabled={locked} className="mt-1 block w-28 rounded-lg bg-black/40 px-3 py-2" />
          </label>
          <button type="submit" disabled={locked} className={button}>Save limit</button>
        </form>
        <p className="text-sm text-white/70">300 seconds is 5 minutes. The limit applies only to new online requests, not the catalog or existing queue.</p>
      </section>}

      <AudioMixer />
      {party && <section className={panel} aria-labelledby="host-after-party-stage-settings">
        <h2 id="host-after-party-stage-settings" className="text-lg font-semibold">After-party Stage</h2>
        <form key={party.overlayInterval} className="flex flex-wrap items-end gap-2" onSubmit={event => {
          event.preventDefault()
          void send({ type: 'overlay.interval', seconds: Number(new FormData(event.currentTarget).get('seconds')) })
        }}>
          <label>Seconds between automatic overlays
            <input name="seconds" type="number" min={15} max={600} step={1} required defaultValue={party.overlayInterval ?? 120}
              disabled={locked} className="mt-1 block w-28 rounded-lg bg-black/40 px-3 py-2" />
          </label>
          <button type="submit" disabled={locked} className={button}>Save interval</button>
        </form>
      </section>}

      <section className={panel} aria-labelledby="host-catalog-settings">
        <h2 id="host-catalog-settings" className="text-lg font-semibold">Catalog maintenance</h2>
        <AddYouTubeVideo />
      </section>
      <section className="space-y-3 rounded-2xl border border-rose-400/40 bg-rose-950/20 p-5" aria-labelledby="host-danger-zone">
        <h2 id="host-danger-zone" className="text-lg font-semibold text-rose-200">Danger Zone</h2>
        <p className="text-sm text-white/80">Resetting stops playback, clears queues and scores, and asks guests to register again.</p>
        <button type="button" className="rounded-lg border border-rose-400/50 px-4 py-2 font-semibold text-rose-200 disabled:opacity-40"
          disabled={locked} onClick={() => void resetEvent()}>{resetting ? 'Resetting…' : 'Reset party'}</button>
        {resetMessage && <p role="status" className="text-sm text-white/80">{resetMessage}</p>}
      </section>
    </div>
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
  const field = 'mt-1 block w-full min-w-0 rounded-lg border border-white/15 bg-black/40 p-2'
  return <details className="rounded-xl bg-black/30 p-3">
    <summary className="cursor-pointer font-semibold">Karaoke schedule</summary>
    <form className="mt-3 grid gap-3 sm:grid-cols-2" onSubmit={event => {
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
  return <details className="rounded-xl bg-black/30 p-3">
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
