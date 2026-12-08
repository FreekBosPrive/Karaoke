import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import type { Battle } from '../state/battle'
import { ordinalPosition } from '../state/battle'
import type { Song } from '../state/types'
import { GuestCharacter } from './GuestCharacter'
import './battle-stage-overlay.css'

const entrySparks = Array.from({ length: 28 }, (_, index) => {
  const heading = index * 137.508 * Math.PI / 180
  const plume = .65 + (index * 7 % 11) / 25
  return {
    '--spark-x': Math.cos(heading) * plume,
    '--spark-y': Math.sin(heading) * plume,
    '--spark-angle': `${index * 137.508}deg`,
    '--spark-color': ['#fff1b0', '#ff982f', '#fa64fb', '#c5adff'][index % 4],
    '--spark-delay': `${index % 5 * 19}ms`,
    '--spark-life': `${570 + index % 7 * 68}ms`,
  } as CSSProperties
})

const embers = Array.from({ length: 8 }, (_, index) => ({
  '--ember-x': `${index < 4 ? 7 + index * 10 : 62 + (index - 4) * 10}%`,
  '--ember-delay': `${-.65 * index}s`, '--ember-speed': `${2.7 + index % 3 * .7}s`,
}) as CSSProperties)

/** Overlay only. No player or audio state is touched. */
export function BattleStageOverlay({ battle, song, christmas = false, extraMotion = true }: { battle: Battle; song?: Song; christmas?: boolean; extraMotion?: boolean }) {
  const reducedMotion = useReducedMotion()
  const callout = useRef<HTMLDivElement>(null)
  const confirmed = battle.status === 'confirmed'
  const declined = battle.status === 'declined'
  const cueDelay = confirmed ? 0 : .65
  const [entryComplete, setEntryComplete] = useState(false)
  const showMotion = extraMotion && !reducedMotion
  const showEntry = showMotion && !confirmed && !declined && !entryComplete

  useEffect(() => {
    if (reducedMotion || declined) return
    let cancelled = false
    const timer = window.setTimeout(() => {
      void import('canvas-confetti').then(({ default: confetti }) => {
        const bounds = callout.current?.getBoundingClientRect()
        if (cancelled || !bounds) return
        void confetti({
          particleCount: confirmed ? 60 : 28, spread: confirmed ? 110 : 75,
          startVelocity: confirmed ? 34 : 24, ticks: 50, scalar: .75,
          shapes: ['star'], colors: ['#fbbf24', '#fde68a', '#fff7ed'],
          origin: { x: (bounds.left + bounds.width / 2) / window.innerWidth, y: bounds.bottom / window.innerHeight },
          disableForReducedMotion: true,
        })
      })
    }, (cueDelay + .18) * 1000)
    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [confirmed, cueDelay, declined, reducedMotion])

  const fighter = (index: 0 | 1) => {
    const singer = battle.singers[index]
    const highlighted = battle.decisions[singer.deviceId] === 'accept'
    return (
      <motion.div key={singer.deviceId}
        initial={reducedMotion ? false : { opacity: 0, x: index === 0 ? -140 : 140 }}
        animate={{ opacity: 1, x: 0, scale: reducedMotion ? 1 : highlighted ? 1.04 : 0.96 }}
        transition={{ x: { type: 'spring', stiffness: 160, damping: 18, delay: .18 }, opacity: { delay: .18 } }}
        className={`battle-invite-fighter min-w-0 rounded-2xl border-4 p-4 text-center shadow-2xl ${highlighted ? 'border-yellow-300 bg-purple-900/95' : 'border-white/30 bg-slate-900/85'}`}>
        <GuestCharacter guestId={singer.guestId} fighter={singer.fighter} className="mx-auto w-[clamp(3rem,17vh,11rem)] max-w-full" />
        <div className="mt-2 truncate text-2xl font-black uppercase">{singer.name}</div>
        <div className="text-sm font-semibold text-amber-200">{highlighted ? 'ACCEPTED' : battle.decisions[singer.deviceId] === 'decline' ? 'DECLINED' : declined ? 'SOLO' : 'WAITING'}</div>
      </motion.div>
    )
  }
  return (
    <div className={`pointer-events-none absolute inset-0 z-[65] overflow-hidden${showEntry ? ' battle-invite-impact' : ''}`}
      data-battle-motion={showMotion ? battle.status : undefined} data-christmas-guests={christmas ? '' : undefined}>
      {showMotion && <div className="battle-energy" aria-hidden="true">
        <i className="battle-beam" /><i className="battle-beam" />
        {embers.map((style, index) => <i key={index} className="battle-ember" style={style} />)}
      </div>}
      {showEntry && <div className="battle-entry-blast" aria-hidden="true">
        <i className="battle-entry-flare" />
        <i className="battle-entry-ring" /><i className="battle-entry-ring" />
        <i className="battle-entry-ring" onAnimationEnd={() => setEntryComplete(true)} />
        {entrySparks.map((style, index) => <i key={index} className="battle-entry-spark" style={style} />)}
      </div>}
      <aside aria-label="Karaoke battle" className="pointer-events-none absolute inset-x-6 top-[22%] z-[65] mx-auto max-w-4xl text-white">
        <motion.div initial={reducedMotion ? false : { opacity: 0, scale: .92 }} animate={{ opacity: 1, scale: 1 }}
          className="battle-invite-panel rounded-3xl border-4 border-amber-400 bg-black/85 p-[min(3vh,1.5rem)] text-center shadow-[0_0_60px_rgba(251,191,36,0.4)]">
          <h2 className="break-words text-[clamp(1.25rem,min(5.5vw,6vh),3rem)] font-black uppercase leading-tight">
            {song?.title || 'Karaoke battle'}
          </h2>
          {song?.artist && <p className="mt-1 break-words text-[clamp(1rem,3vh,1.5rem)] font-semibold text-amber-200">{song.artist}</p>}
          <div className="my-[min(2vh,1rem)] grid grid-cols-[1fr_auto_1fr] items-center gap-4">
            {fighter(0)}
            <div className="battle-invite-versus text-[clamp(1.5rem,7vh,3rem)] font-black italic text-yellow-300">VS</div>
            {fighter(1)}
          </div>
          <div aria-live="polite">
            <motion.div key={battle.status} ref={callout}
              initial={reducedMotion ? false : { opacity: 0, scale: .86 }}
              animate={reducedMotion ? { opacity: 1, scale: 1 } : { opacity: [0, 1, 1], scale: [.86, confirmed ? 1.16 : 1.08, 1] }}
              transition={{ duration: .48, delay: cueDelay, times: [0, .4, 1] }}
              className="relative px-2 py-1">
              {!reducedMotion && <motion.span aria-hidden initial={{ opacity: 0, scale: .65 }}
                animate={{ opacity: [0, confirmed ? .55 : .32, 0], scale: [.65, 1.05, 1.2] }}
                transition={{ duration: .56, delay: cueDelay, times: [0, .32, 1] }}
                className="absolute inset-0 rounded-full bg-[radial-gradient(ellipse,rgba(251,191,36,0.85),transparent_72%)]" />}
              {!confirmed && !declined && <p className="relative text-[clamp(.75rem,2.5vh,1.125rem)] font-black uppercase tracking-widest text-amber-200">Do you want this battle?</p>}
              <p className="battle-invite-headline relative text-[clamp(1.25rem,min(5vw,6vh),3rem)] font-black uppercase leading-tight text-yellow-300 [text-shadow:0_0_18px_rgba(251,191,36,.65)]">
                {confirmed ? 'Battle on!' : declined ? 'Battle declined' : <><span aria-hidden>⚡ </span>Make some noise!</>}
              </p>
            </motion.div>
          </div>
        </motion.div>
      </aside>
    </div>
  )
}

export function BattleQueuePositionOverlay({ battle, positions, christmas = false }: {
  battle: Battle; positions: [number | null, number | null]; christmas?: boolean
}) {
  const together = battle.status === 'confirmed' && positions[0] !== null && positions[0] === positions[1]
  return (
    <div className="pointer-events-none absolute inset-0 z-[65] overflow-hidden" data-christmas-guests={christmas ? '' : undefined}>
      <aside aria-label="Battle queue position" className="absolute inset-x-6 top-[22%] mx-auto max-w-4xl text-white">
        <div className="battle-invite-panel rounded-3xl border-4 border-amber-400 bg-black/85 p-[min(3vh,1.5rem)] text-center shadow-[0_0_60px_rgba(251,191,36,0.4)]">
          {together ? <>
            <p className="text-[clamp(1rem,3vh,1.5rem)] font-semibold text-amber-200">{battle.singers.map(singer => singer.name).join(' & ')}</p>
            <p className="mt-3 text-[clamp(1.5rem,min(5vw,6vh),3rem)] font-black uppercase">You are {ordinalPosition(positions[0]!)} in the queue</p>
          </> : <>
            <h2 className="text-[clamp(1.5rem,min(5vw,6vh),3rem)] font-black uppercase">Your places in the queue</h2>
            {battle.singers.map((singer, index) => <p key={singer.entryId} className="mt-3 text-[clamp(1rem,3vh,1.5rem)] font-semibold text-amber-200">
              {singer.name}: {positions[index] === null ? 'No longer in the queue' : `${ordinalPosition(positions[index]!)} in the queue`}
            </p>)}
          </>}
        </div>
      </aside>
    </div>
  )
}
