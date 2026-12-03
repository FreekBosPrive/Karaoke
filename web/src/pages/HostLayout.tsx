import { useEffect } from 'react'
import { NavLink, Outlet, useLocation } from 'react-router-dom'
import { Shell } from '../ui/Shell'
import { HostGate } from './HostPage'
import { useHostParty } from '../app/useHostParty'

const pages = [
  { label: 'Pre-party', path: '/host/pre-party' },
  { label: 'Karaoke', path: '/host' },
  { label: 'After-party', path: '/host/after-party' },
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

  return (
    <>
      <nav aria-label="Host pages" className="mb-5 flex flex-wrap items-center gap-2">
        {pages.map(page => (
          <NavLink key={page.path} to={page.path} end className={({ isActive }) =>
            `rounded-xl border px-4 py-2 font-semibold ${isActive ? 'border-white/30 bg-white/15 text-white' : 'border-white/10 bg-black/30 text-white/70 hover:text-white'}`
          }>{page.label}</NavLink>
        ))}
        <NavLink to="/host/audio" className="ml-auto rounded-xl border border-white/10 bg-black/30 px-4 py-2 text-sm text-white/80 hover:text-white">Audio settings</NavLink>
      </nav>
      <Outlet context={party} />
    </>
  )
}
