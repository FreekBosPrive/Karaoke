import { useEffect, useRef, useState } from 'react'
import type { CSSProperties } from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import './singer-score-bar.css'

type SingerScoreBarProps = {
  name: string
  fillPct: number
  heat: number
  playingEntryId: string | null
  isAhead: boolean
}

const impactDurationMs = 1200
const sparks = Array.from({ length: 60 }, (_, index) => {
  const angle = ((index * 137.5) % 360) * Math.PI / 180
  const distance = 90 + (index * 41) % 300
  const travelX = Math.cos(angle) * distance
  const travelY = Math.sin(angle) * distance * 0.56 + 62
  const speed = 440 + (index * 47) % 570
  const tint = index % 6 === 0 ? 319 : 17 + (index * 7) % 39

  return {
    '--origin': `${7 + (index * 37) % 87}%`,
    '--travel-x': `${travelX}px`,
    '--travel-y': `${travelY}px`,
    '--angle': `${Math.atan2(travelY, travelX) * 180 / Math.PI}deg`,
    '--length': `${15 + (index * 13) % 44}px`,
    '--thickness': `${2 + index % 5}px`,
    '--duration': `${speed}ms`,
    '--delay': `${(index * 17) % 105}ms`,
    '--tint': tint,
  } as CSSProperties
})

const flames = Array.from({ length: 18 }, (_, index) => ({
  '--origin': `${3 + index * 5.5}%`,
  '--height': `${28 + (index * 17) % 44}px`,
  '--lean': `${-24 + (index * 29) % 49}deg`,
  '--duration': `${360 + (index * 47) % 430}ms`,
  '--delay': `${-(index * 97) % 700}ms`,
} as CSSProperties))

const embers = Array.from({ length: 18 }, (_, index) => ({
  '--origin': `${3 + (index * 37) % 94}%`,
  '--travel-x': `${-44 + (index * 37) % 115}px`,
  '--travel-y': `${(index % 4 === 0 ? 1 : -1) * (22 + (index * 17) % 54)}px`,
  '--duration': `${640 + (index * 47) % 690}ms`,
  '--delay': `${-(index * 137) % 1200}ms`,
} as CSSProperties))

export function SingerScoreBar({ name, fillPct, heat, playingEntryId, isAhead }: SingerScoreBarProps) {
  const reducedMotion = useReducedMotion()
  const previous = useRef({ playingEntryId, isAhead })
  const [impactEntryId, setImpactEntryId] = useState<string | null>(null)

  useEffect(() => {
    const last = previous.current
    previous.current = { playingEntryId, isAhead }

    if (!playingEntryId || last.playingEntryId !== playingEntryId || !isAhead || last.isAhead || reducedMotion) {
      setImpactEntryId(null)
      return
    }

    setImpactEntryId(playingEntryId)
    const timer = window.setTimeout(() => setImpactEntryId(null), impactDurationMs)
    return () => window.clearTimeout(timer)
  }, [playingEntryId, isAhead, reducedMotion])

  const impact = Boolean(isAhead && !reducedMotion && impactEntryId && impactEntryId === playingEntryId)
  const phase = isAhead ? 'leading' : playingEntryId ? 'playing' : 'idle'

  return (
    <div
      className={`singer-score-bar singer-score-bar--${phase}${impact ? ' singer-score-bar--impact' : ''}`}
      style={{ '--heat': heat } as CSSProperties}
    >
      <div className="singer-score-track" aria-hidden="true" />
      <motion.div
        className="singer-score-fill"
        aria-hidden="true"
        initial={false}
        animate={{ width: `${fillPct}%` }}
        transition={reducedMotion ? { duration: 0 } : { type: 'spring', stiffness: 280, damping: 26 }}
      >
        <div className="singer-score-body">
          {isAhead && !reducedMotion && (
            <div className="singer-flames">
              {flames.map((style, index) => <i key={index} style={style} />)}
            </div>
          )}
          <div className="singer-score-core"><div className="singer-score-sweep" /></div>
        </div>
        {!reducedMotion && (isAhead || heat >= 0.28) && (
          <div className="singer-embers">
            {embers.slice(0, isAhead ? embers.length : Math.ceil(embers.length * heat)).map((style, index) => (
              <i key={index} style={style} />
            ))}
          </div>
        )}
      </motion.div>
      {impact && (
        <div className="singer-impact" aria-hidden="true">
          <div className="singer-impact-front" />
          <div className="singer-impact-ring" />
          <div className="singer-impact-ring singer-impact-ring--echo" />
          {sparks.map((style, index) => <i key={index} style={style} />)}
        </div>
      )}
      <div className="singer-score-name truncate">{name}</div>
    </div>
  )
}
