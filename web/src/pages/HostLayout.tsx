import { useEffect, useState } from 'react'
import { NavLink, Outlet, useLocation } from 'react-router-dom'
import { Shell } from '../ui/Shell'
import { HostGate } from './HostPage'
import { useHostParty, type Mode } from '../app/useHostParty'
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
      <Outlet context={party} />
    </>
  )
}
