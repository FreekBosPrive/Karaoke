import { useEffect, useState } from 'react'
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { Shell } from '../ui/Shell'
import { HostGate } from './HostPage'
import { useHostParty, type Mode, type OptionalMode } from '../app/useHostParty'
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
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const [switching, setSwitching] = useState<Mode | null>(null)
  const liveMode = unavailable ? undefined : data?.state.mode

  async function selectMode({ mode, path }: (typeof pages)[number]) {
    if (mode === liveMode || (!liveMode && mode === 'karaoke')) {
      if (pathname.replace(/\/$/, '') !== path) void navigate(path)
      return
    }
    setSwitching(mode)
    try {
      const state = await send({ type: 'mode.set', mode })
      if (state?.mode === mode) void navigate(path)
    } finally {
      setSwitching(null)
    }
  }

  async function setModeAvailability(mode: OptionalMode, enabled: boolean) {
    const state = await send({ type: 'mode.setEnabled', mode, enabled })
    if (!enabled && liveMode === mode && state?.mode === 'karaoke') void navigate('/host')
  }

  return (
    <>
      <section aria-labelledby="live-mode-heading" className="mb-5 space-y-3 rounded-2xl border border-white/10 bg-white/5 p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="live-mode-heading" className="font-semibold">Live event mode</h2>
          <NavLink to="/host/audio" className="rounded-lg border border-white/10 bg-black/30 px-3 py-2 text-sm text-white/80 hover:text-white">Audio settings</NavLink>
        </div>
        <div role="group" aria-label="Switch live mode" aria-busy={switching !== null} className="grid grid-cols-3 gap-2">
          {pages.map(page => {
            const live = liveMode === page.mode
            const karaoke = page.mode === 'karaoke'
            const enabled = karaoke || data?.state.enabledModes?.[page.mode] === true
            const onPage = pathname.replace(/\/$/, '') === page.path
            let status = 'Ready'
            if (switching === page.mode) status = 'Switching…'
            else if (live) status = 'Live now'
            else if (!liveMode) status = karaoke ? 'Open controls' : unavailable ? 'Unavailable' : 'Checking…'
            else if (!enabled) status = 'Disabled'
            else if (isPlaying && !karaoke) status = 'Song in progress'
            return (
              <button key={page.mode} type="button" aria-pressed={live} aria-current={onPage ? 'page' : undefined}
                disabled={busy || switching !== null || (!karaoke && (!liveMode || !enabled || (!live && isPlaying)))}
                onClick={() => void selectMode(page)}
                className={`min-h-16 rounded-xl border px-2 py-2 text-center focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white disabled:cursor-not-allowed sm:px-4 ${live ? 'border-emerald-300 bg-emerald-300/15 text-emerald-100' : 'border-white/15 bg-black/30 hover:enabled:border-white/50 disabled:text-white/50'}`}>
                <span className="block text-sm font-semibold sm:text-base">{page.label}</span>
                <span className="mt-0.5 block text-xs">{live && <span aria-hidden="true">● </span>}{status}</span>
              </button>
            )
          })}
        </div>
        <p role="status" className="text-sm text-white/70">{unavailable ? 'Live mode unavailable. You can still open the Karaoke controls.' : !liveMode ? 'Checking which mode is live…' : isPlaying ? 'Finish the Karaoke song before switching to a party mode.' : 'Select a mode to switch what guests and the stage see.'}</p>
        <details className="text-sm text-white/80">
          <summary className="w-fit cursor-pointer">Enable or disable party modes</summary>
          <div className="mt-2 flex flex-wrap gap-x-5 gap-y-2">
            {pages.filter(page => page.mode !== 'karaoke').map(({ mode, label }) => (
              <label key={mode} className="flex items-center gap-2">
                <input type="checkbox" checked={data?.state.enabledModes?.[mode] === true} disabled={!liveMode || busy || switching !== null}
                  onChange={event => void setModeAvailability(mode, event.currentTarget.checked)} />
                {label}
              </label>
            ))}
          </div>
          <p className="mt-2 text-white/60">Enabling a mode makes it selectable. Disabling the live party mode switches the event to Karaoke.</p>
        </details>
        {error && <p role="alert" className="text-sm text-rose-300">{error}</p>}
      </section>
      <Outlet context={party} />
    </>
  )
}
