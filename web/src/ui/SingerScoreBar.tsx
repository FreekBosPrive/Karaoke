import { useEffect, useRef, useState } from 'react'
import type { CSSProperties } from 'react'
import { preload } from 'react-dom'
import { motion, useReducedMotion } from 'framer-motion'
import { ElectricRim, SparkBurst } from './SingerScoreEffects'
import fireTexture from './assets/singer-fire.webp'
import './singer-score-bar.css'

type SingerScoreBarProps = {
  name: string
  fillPct: number
  leaderFillPct: number | null
  playingEntryId: string | null
  isAhead: boolean
}

const impactDurationMs = 1080
const embers = Array.from({ length: 14 }, (_, index) => ({
  '--origin': `${3 + (index * 37) % 94}%`,
  '--travel-x': `${-38 + (index * 37) % 91}px`,
  '--travel-y': `${(index % 4 === 0 ? 1 : -1) * (18 + (index * 17) % 47)}px`,
  '--duration': `${680 + (index * 47) % 630}ms`,
  '--delay': `${-(index * 137) % 1200}ms`,
} as CSSProperties))

export function SingerScoreBar({ name, fillPct, leaderFillPct, playingEntryId, isAhead }: SingerScoreBarProps) {
  const reducedMotion = useReducedMotion()
  const previous = useRef({ playingEntryId, leaderFillPct, hasCrossed: isAhead })
  const [impact, setImpact] = useState<{ entryId: string; origin: number } | null>(null)
  const hasLeader = leaderFillPct !== null

  useEffect(() => {
    if (!reducedMotion && hasLeader) preload(fireTexture, { as: 'image' })
  }, [reducedMotion, hasLeader])

  useEffect(() => {
    const last = previous.current
    const samePerformance = last.playingEntryId === playingEntryId
    previous.current = { playingEntryId, leaderFillPct, hasCrossed: isAhead || (samePerformance && last.hasCrossed) }

    if (!playingEntryId || !samePerformance || !isAhead || reducedMotion) {
      setImpact(null)
    } else if (!last.hasCrossed && last.leaderFillPct !== null) {
      setImpact({ entryId: playingEntryId, origin: last.leaderFillPct })
    }
  }, [playingEntryId, isAhead, leaderFillPct, reducedMotion])

  useEffect(() => {
    if (!impact) return
    const timer = window.setTimeout(() => setImpact(null), impactDurationMs)
    return () => window.clearTimeout(timer)
  }, [impact])

  const pressure = leaderFillPct === null ? 0 : fillPct / Math.max(leaderFillPct, 0.01)
  const phase = !playingEntryId ? 'idle' : isAhead ? 'leading' : pressure >= 0.75 ? 'closing' : 'cool'
  const blasting = impact !== null && phase === 'leading' && !reducedMotion && impact.entryId === playingEntryId

  return (
    <div className={`singer-score-bar singer-score-bar--${phase}`}>
      <div className="singer-score-track" aria-hidden="true" />
      <motion.div
        className="singer-score-fill"
        aria-hidden="true"
        initial={false}
        animate={{ width: `${fillPct}%` }}
        transition={reducedMotion ? { duration: 0 } : { type: 'spring', stiffness: 280, damping: 27 }}
      >
        <motion.div
          className="singer-score-recoil"
          animate={blasting ? {
            x: [0, -22, 16, -12, 8, -4, 0],
            y: [0, 5, -4, 3, -2, 1, 0],
            rotate: [0, -1.5, 1.15, -.75, .5, -.2, 0],
          } : { x: 0, y: 0, rotate: 0 }}
          transition={{ duration: blasting ? .55 : 0, ease: 'easeOut' }}
        >
          <motion.div
            className="singer-score-body"
            animate={phase === 'leading' && !reducedMotion ? { scaleY: [1, 1.42, 1.08, 1.26, 1] } : { scaleY: 1 }}
            transition={phase === 'leading' && !reducedMotion ? {
              duration: 1.28, delay: blasting ? .24 : 0, repeat: Infinity, ease: 'easeInOut',
            } : { duration: 0 }}
          >
            {phase === 'leading' && !reducedMotion && (
              <div className="singer-fire">
                <div className="singer-fire-strip" />
                <div className="singer-fire-strip singer-fire-strip--underside" />
              </div>
            )}
            <div className="singer-score-core"><div className="singer-score-sweep" /></div>
            {(phase === 'closing' || blasting) && !reducedMotion && <ElectricRim />}
          </motion.div>
          {phase === 'leading' && !reducedMotion && (
            <div className="singer-embers">
              {embers.map((style, index) => <i key={index} style={style} />)}
            </div>
          )}
        </motion.div>
      </motion.div>
      {blasting && (
        <div className="singer-impact" aria-hidden="true" style={{ left: `${impact.origin}%` }}>
          <motion.div
            className="singer-impact-flash"
            initial={{ opacity: 1, scale: .35 }}
            animate={{ opacity: [1, 1, .67, 0], scale: [.35, 1.6, 1.7, 2.25] }}
            transition={{ duration: .47, times: [0, .17, .42, 1], ease: 'easeOut' }}
          />
          <motion.div
            className="singer-impact-ring"
            initial={{ opacity: .92, scale: .15 }}
            animate={{ opacity: [.92, .78, 0], scale: [.15, 1.65, 3.65] }}
            transition={{ duration: .68, ease: 'easeOut' }}
          />
          <SparkBurst />
        </div>
      )}
      <div className="singer-score-name truncate"><span>{name}</span></div>
    </div>
  )
}
