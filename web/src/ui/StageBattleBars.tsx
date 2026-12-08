import { useEffect, useRef, useState } from 'react'
import { animate, motion, stagger, useMotionValue, useReducedMotion, useTransform } from 'framer-motion'
import { setStageSound } from '../app/stageBridge'
import { activeBattleSinger, type Battle } from '../state/battle'
import type { SingerScoreStyle } from '../theme/types'
import { SingerScoreBar } from './SingerScoreBar'
import { scoreProfiles } from './singer-score-profiles'

export const battleRevealMs = 2900
const transferAt = 550
const chargeAt = 1050
const impactAt = 1850
const setLeadSound = (playing: boolean) => setStageSound('boom', playing)

function PointCounter({ score, duration }: { score: number; duration: number }) {
  const value = useMotionValue(score)
  const rounded = useTransform(value, current => Math.round(current).toString())
  useEffect(() => {
    const controls = animate(value, score, { duration, ease: 'easeOut' })
    return () => controls.stop()
  }, [duration, score, value])
  return <motion.strong className="tabular-nums">{rounded}</motion.strong>
}

export function StageBattleBars({ battle, record, scoreStyle }: {
  battle: Battle; record?: number; scoreStyle: SingerScoreStyle
}) {
  const reducedMotion = useReducedMotion()
  const bars = useRef<HTMLDivElement>(null)
  const active = activeBattleSinger(battle)
  const previousSinger = useRef(active)
  const [phase, setPhase] = useState<'hold' | 'transfer' | 'charge' | 'impact'>('hold')
  const finished = battle.status === 'finished'
  const winner = battle.winner ?? 0
  const loser = winner === 0 ? 1 : 0
  const raw = battle.scores ?? [0, 0]
  const total = battle.awardedPoints ?? 0
  const newRecord = record !== undefined && total > record
  const draining = finished && (reducedMotion || phase !== 'hold')
  const charged = finished && (reducedMotion || phase === 'impact')
  const scores = raw.map((score, index) => draining && index === loser ? 0 : charged && index === winner ? total : score)
  const baseline = record && record > 0 ? record : 30
  const peak = Math.max(...raw, ...scores)
  const scale = peak > baseline ? peak * 1.12 : baseline
  const percent = (score: number) => 100 * score / scale
  const transferScale = Math.max(...raw) > baseline ? Math.max(...raw) * 1.12 : baseline
  const arcStart = Math.max(4, 100 * raw[loser] / transferScale)
  const arcEnd = Math.max(4, 100 * raw[winner] / transferScale)

  useEffect(() => {
    const previous = previousSinger.current
    previousSinger.current = active
    if (finished || reducedMotion || previous === active || active === 'both') return
    let cancelled = false
    void import('canvas-confetti').then(({ default: confetti }) => {
      const bounds = bars.current?.getBoundingClientRect()
      if (cancelled || !bounds) return
      void confetti({ particleCount: 24, spread: 28, angle: active === 0 ? 90 : 270,
        origin: { x: (bounds.left + bounds.width * .12) / window.innerWidth, y: (bounds.top + bounds.height / 2) / window.innerHeight },
        startVelocity: 17, gravity: .35, ticks: 35, scalar: .75, colors: scoreProfiles[scoreStyle].colors, disableForReducedMotion: true })
    }).catch(() => undefined)
    return () => { cancelled = true }
  }, [active, finished, reducedMotion, scoreStyle])

  useEffect(() => {
    if (!finished) return
    const timers: number[] = []
    let playingBoom = false
    let cancelled = false
    if (reducedMotion) return
    const schedule = (callback: () => void, delay: number) => timers.push(window.setTimeout(callback, delay))
    schedule(() => setPhase('transfer'), transferAt)
    schedule(() => {
      setPhase('charge')
      if (newRecord) {
        playingBoom = true
        setStageSound('boom', true)
      }
    }, chargeAt)
    schedule(() => {
      setPhase('impact')
      if (!newRecord) return
      void import('canvas-confetti').then(({ default: confetti }) => {
        const bounds = bars.current?.getBoundingClientRect()
        if (cancelled || !bounds) return
        const y = (bounds.top + bounds.height * (winner === 0 ? .2 : .8)) / window.innerHeight
        const colors = scoreProfiles[scoreStyle].colors
        for (const side of [.2, .8]) {
          const x = (bounds.left + bounds.width * side) / window.innerWidth
          void confetti({ particleCount: 65, spread: 360, startVelocity: 34, ticks: 75,
            origin: { x, y }, colors, disableForReducedMotion: true })
        }
      }).catch(() => undefined)
    }, impactAt)
    return () => {
      cancelled = true
      timers.forEach(timer => window.clearTimeout(timer))
      if (playingBoom) setStageSound('boom', false)
    }
  }, [finished, newRecord, reducedMotion, scoreStyle, winner])

  const colors = scoreProfiles[scoreStyle].colors
  const transfer = !reducedMotion && draining && raw[loser] > 0
  return (
    <div ref={bars} className="relative flex flex-col gap-3" aria-label="Karaoke battle score bars">
      {battle.singers.map((singer, index) => {
        const onMic = !finished && (active === 'both' || active === index)
        const opponent = index === 0 ? 1 : 0
        const leading = !finished && raw[index] > raw[opponent]
        const shock = !reducedMotion && finished && newRecord && phase === 'impact' && winner === index
        return (
          <motion.div key={singer.entryId} layoutId={!reducedMotion && finished && winner === index ? `battle-winner-${battle.id}` : undefined}
            className="relative [&_.singer-score-name]:pr-20" initial={false}
            animate={{ opacity: finished ? (draining && index === loser ? .38 : 1) : onMic ? 1 : .7,
              x: shock ? [0, -19, 15, -12, 8, -5, 0] : 0, rotate: shock ? [0, -4, 4, -2, 2, 0] : 0,
              scale: shock ? [1, 1.13, .96, 1.06, 1] : 1 }}
            transition={{ duration: shock ? .58 : .28 }}>
            <SingerScoreBar scoreStyle={scoreStyle} name={singer.name}
              fillPct={percent(scores[index])} leaderFillPct={!finished ? percent(raw[opponent]) : null}
              playingEntryId={!finished || (charged && winner === index) ? singer.entryId : null}
              isAhead={leading || (finished && newRecord && phase === 'impact' && winner === index)}
              battleScores={raw}
              onLeadSound={setLeadSound} />
            <span className="absolute inset-y-0 right-5 z-10 flex items-center text-lg text-white drop-shadow">
              <PointCounter score={scores[index]} duration={reducedMotion ? 0 : finished ? .72 : .16} />
            </span>
            {onMic && !reducedMotion && <motion.span layoutId={active === 'both' ? undefined : 'battle-mic-glow'} className="pointer-events-none absolute inset-0 z-[2] rounded-full"
              style={{ boxShadow: `0 0 16px ${colors[2]}, inset 0 0 0 1px ${colors[1]}` }}
              transition={{ type: 'spring', stiffness: 400, damping: 27 }} />}
            {shock && <motion.span aria-hidden="true" className="absolute inset-0 z-20 rounded-full border-2"
              style={{ borderColor: colors[0], boxShadow: `0 0 25px ${colors[2]}` }} initial={{ opacity: 1, scale: 1 }}
              animate={{ opacity: 0, scaleX: 1.42, scaleY: 3 }} transition={{ duration: .65, ease: 'easeOut' }} />}
          </motion.div>
        )
      })}
      {transfer && <motion.span aria-hidden="true" className="absolute z-20 h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full"
        style={{ background: colors[0], boxShadow: `0 0 12px 5px ${colors[2]}, 0 0 32px 10px ${colors[3]}` }}
        initial={{ left: `${arcStart}%`, top: loser === 0 ? '20%' : '80%', opacity: 1 }}
        animate={{ left: [`${arcStart}%`, `${Math.min(96, Math.max(arcStart, arcEnd) + 14)}%`, `${arcEnd}%`],
          top: loser === 0 ? ['20%', '44%', '80%'] : ['80%', '56%', '20%'], opacity: [1, 1, 0], scale: [1, 1.5, .4] }}
        transition={{ duration: .62, ease: 'easeInOut' }} />}
      {transfer && Array.from({ length: 16 }, (_, index) => {
        const drift = 3 + index * 7 % 10
        const color = colors[index % colors.length]
        const top = loser === 0 ? ['20%', '44%', '80%'] : ['80%', '56%', '20%']
        return <motion.i key={index} aria-hidden="true" className="absolute z-20 h-1 w-1 rounded-full"
          style={{ background: color, boxShadow: `0 0 9px 2px ${color}` }}
          initial={{ left: `${arcStart}%`, top: top[0], opacity: 0 }}
          animate={{ left: [`${arcStart}%`, `${Math.min(98, Math.max(arcStart, arcEnd) + drift)}%`, `${arcEnd}%`],
            top, opacity: [0, 1, 0], scale: [.6, index % 3 === 0 ? 2 : 1, .2] }}
          transition={{ delay: stagger(.016)(index, 16), duration: .72, ease: 'easeInOut' }} />
      })}
    </div>
  )
}
