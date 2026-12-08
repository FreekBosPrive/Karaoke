import { useEffect, useEffectEvent, useRef, useState } from 'react'
import type { CSSProperties } from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import type { SingerScoreStyle } from '../theme/types'
import { ElectricRim, LeadAtmosphere, SparkBurst } from './SingerScoreEffects'
import { ChristmasLeadFireworks } from './ChristmasLeadFireworks'
import { scoreProfiles } from './singer-score-profiles'
import { isFirstBattleScore } from './battleLeadImpact'
import './singer-score-bar.css'

type SingerScoreBarProps = {
  scoreStyle: SingerScoreStyle
  name: string
  fillPct: number
  leaderFillPct: number | null
  playingEntryId: string | null
  isAhead: boolean
  battleScores?: readonly [number, number]
  compact?: boolean
  onLeadSound?: (playing: boolean) => void
}

const impactDurationMs = 1900
const boomLeadInMs = 800
const embers = Array.from({ length: 14 }, (_, index) => ({
  '--origin': `${3 + (index * 37) % 94}%`,
  '--travel-x': `${-38 + (index * 37) % 91}px`,
  '--travel-y': `${-(18 + (index * 17) % 47)}px`,
  '--duration': `${680 + (index * 47) % 630}ms`,
  '--delay': `${-(index * 137) % 1200}ms`,
} as CSSProperties))

function ScoreFlames({ scoreStyle }: { scoreStyle: SingerScoreStyle }) {
  const { paths, columns } = scoreProfiles[scoreStyle]
  const width = 145 / columns
  return (
    <div className="singer-fire">
      {Array.from({ length: columns }, (_, index) => (
        <svg key={index} viewBox="0 0 90 81" preserveAspectRatio="none" style={{
          left: `${index / (columns - 1) * (100 - width)}%`, width: `${width}%`, height: 43 + index * 29 % 40,
          '--tempo': `${135 + index * 17 % 126}ms`, '--delay': `${-index * 77}ms`,
        } as CSSProperties}>
          {paths.map(path => <path key={path} d={path} />)}
        </svg>
      ))}
    </div>
  )
}

export function SingerScoreBar({ scoreStyle, name, fillPct, leaderFillPct, playingEntryId, isAhead, battleScores, compact = false, onLeadSound }: SingerScoreBarProps) {
  const reducedMotion = useReducedMotion()
  const previous = useRef({ playingEntryId, isAhead, scoreStyle })
  const battleHasScored = useRef(battleScores?.some(score => score > 0) ?? false)
  const readCrossing = useEffectEvent(() => ({ leaderFillPct, onLeadSound, battleScores }))
  const [impact, setImpact] = useState<{ entryId: string; origin: number; style: SingerScoreStyle } | null>(null)

  useEffect(() => {
    const last = previous.current
    const samePerformance = last.playingEntryId === playingEntryId && last.scoreStyle === scoreStyle
    previous.current = { playingEntryId, isAhead, scoreStyle }

    if (!playingEntryId || !samePerformance || !isAhead) {
      setImpact(null)
      return
    }
    const crossing = readCrossing()
    if (last.isAhead || crossing.leaderFillPct === null || isFirstBattleScore(battleHasScored.current, crossing.battleScores)) return

    const origin = compact ? 78 : crossing.leaderFillPct
    crossing.onLeadSound?.(true)
    const timer = reducedMotion ? undefined : window.setTimeout(
      () => setImpact({ entryId: playingEntryId, origin, style: scoreStyle }), crossing.onLeadSound ? boomLeadInMs : 0,
    )
    return () => {
      window.clearTimeout(timer)
      crossing.onLeadSound?.(false)
    }
  }, [playingEntryId, isAhead, reducedMotion, scoreStyle, compact])

  useEffect(() => {
    if (battleScores?.some(score => score > 0)) battleHasScored.current = true
  }, [battleScores])

  useEffect(() => {
    if (!impact) return
    const timer = window.setTimeout(() => setImpact(null), impactDurationMs)
    return () => window.clearTimeout(timer)
  }, [impact])

  const pressure = leaderFillPct === null ? 0 : fillPct / Math.max(leaderFillPct, 0.01)
  const phase = !playingEntryId ? 'idle' : isAhead ? 'leading' : pressure >= 0.75 ? 'closing' : 'cool'
  const blasting = impact !== null && phase === 'leading' && !reducedMotion && impact.entryId === playingEntryId && impact.style === scoreStyle
  const leading = phase === 'leading' && !reducedMotion && (!compact || blasting)
  const colors = scoreProfiles[scoreStyle].colors

  return (
    <div className={`singer-score-bar singer-score-bar--${phase}${compact ? ' singer-score-bar--compact' : ''}`} data-score-style={scoreStyle} style={{
      '--score-white': colors[0], '--score-light': colors[1], '--score-bright': colors[2],
      '--score-hot': colors[3], '--score-accent': colors[4],
    } as CSSProperties}>
      {leading && scoreStyle !== 'pixel' && <LeadAtmosphere key={scoreStyle} scoreStyle={scoreStyle} />}
      <div className={`singer-score-rig${blasting ? ' singer-score-rig--impact' : ''}`}>
        <div className="singer-score-track" aria-hidden="true" />
        <motion.div
          className="singer-score-fill"
          aria-hidden="true"
          initial={false}
          animate={{ width: `${fillPct}%` }}
          transition={reducedMotion ? { duration: 0 } : compact ? { duration: .075, ease: 'linear' } : { type: 'spring', stiffness: 280, damping: 27 }}
        >
          <div className="singer-score-body">
            {leading && <ScoreFlames scoreStyle={scoreStyle} />}
            <div className="singer-score-core"><div className="singer-score-sweep" /></div>
            {(phase === 'closing' || blasting) && !reducedMotion && <ElectricRim key={scoreStyle} colors={colors} />}
          </div>
          {leading && (
            <div className="singer-embers">
              {embers.map((style, index) => <i key={index} style={style} />)}
            </div>
          )}
        </motion.div>
        {name && <div className="singer-score-name truncate"><span>{name}</span></div>}
      </div>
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
          <motion.div
            className="singer-impact-ring singer-impact-ring--echo"
            initial={{ opacity: 0, scale: .2 }}
            animate={{ opacity: [0, .85, 0], scale: [.2, 1.3, 5] }}
            transition={{ duration: .78, delay: .12, ease: 'easeOut' }}
          />
          {scoreStyle === 'whiteout' && !compact ? <ChristmasLeadFireworks /> : <SparkBurst scoreStyle={scoreStyle} />}
        </div>
      )}
    </div>
  )
}
