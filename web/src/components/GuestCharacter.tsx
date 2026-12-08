import { useState } from 'react'
import type { Fighter } from '../state/battle'
import { getGuest } from '../state/guests'

export function GuestCharacter({ guestId, fighter, className }: {
  guestId?: string | null
  fighter: Fighter
  className: string
}) {
  const guest = getGuest(guestId)
  const [failedId, setFailedId] = useState<string>()
  return (
    <div aria-hidden="true" className={`grid aspect-square place-items-center overflow-hidden rounded-2xl border border-amber-200/40 bg-gradient-to-br from-purple-900 to-emerald-950 ${className}`}>
      {guest && failedId !== guest.id ? (
        <img key={guest.id} src={`${import.meta.env.BASE_URL}guest-portraits/${guest.id}.webp`} alt="" width={1024} height={1024}
          className="aspect-square h-full w-full object-cover" onError={() => setFailedId(guest.id)} />
      ) : <svg viewBox="0 0 160 160" className="h-full w-full">
        <circle cx="80" cy="76" r="55" fill="#e9c46a" opacity=".16" />
        <path d="M20 42h18m-9-9v18m94-24h14m-7-7v14m-5 50h14m-7-7v14" stroke="#fde68a" strokeWidth="2" strokeLinecap="round" />
        <path d={fighter === 'female' ? 'M46 108V65a34 34 0 0 1 68 0v43Z' : 'M47 73V61a33 33 0 0 1 66 0v12Z'} fill="#342044" />
        <path d="M28 160c5-32 22-49 52-49s47 17 52 49" fill={fighter === 'female' ? '#a61b51' : '#0e766e'} />
        <path d="m54 119 26 24 26-24" fill="none" stroke="#fff1d6" strokeWidth="9" strokeLinejoin="round" />
        <path d="M70 98h20v19l-10 9-10-9Z" fill="#d3916c" />
        <path d="M55 66c0-18 11-29 25-29s25 11 25 29v12c0 15-12 27-25 27S55 93 55 78Z" fill="#f4b989" />
        <path d="M50 62c4-24 15-31 30-31 16 0 28 12 32 32-12-3-21-10-25-18-8 9-22 14-37 17Z" fill="#342044" />
        <path d="M63 73h6m22 0h6m-23 16q6 6 12 0" fill="none" stroke="#492a48" strokeWidth="3" strokeLinecap="round" />
        <path d="m108 114 11 27" stroke="#281938" strokeWidth="9" strokeLinecap="round" />
        <ellipse cx="106" cy="110" rx="8" ry="10" transform="rotate(-23 106 110)" fill="#c4b5fd" />
        <circle cx="116" cy="133" r="7" fill="#f4b989" />
      </svg>}
    </div>
  )
}
