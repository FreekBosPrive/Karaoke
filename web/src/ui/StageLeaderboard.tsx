import { useEffect, useState, type CSSProperties } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { setStageSound } from '../app/stageBridge'
import type { LeaderboardEntry } from '../state/types'
import type { SingerScoreStyle } from '../theme/types'
import { SparkBurst } from './SingerScoreEffects'
import { scoreProfiles } from './singer-score-profiles'
import './stage-leaderboard.css'

export type StageResult = {
  performance: LeaderboardEntry
  before: LeaderboardEntry[]
  after: LeaderboardEntry[]
}

function rankingTheme(scoreStyle: SingerScoreStyle, slots: number): CSSProperties {
  const colors = scoreProfiles[scoreStyle].colors
  return {
    '--rank-row': `${100 / slots}%`, '--rank-slots': slots,
    '--rank-light': colors[0], '--rank-bright': colors[2], '--rank-hot': colors[3], '--rank-accent': colors[4],
  } as CSSProperties
}

function RankingLabel({ entry, badge }: { entry: LeaderboardEntry; badge: string }) {
  return (
    <div className="stage-ranking-label">
      <strong className="stage-ranking-badge">{badge}</strong>
      <div className="stage-ranking-name"><strong>{entry.singerName}</strong> <span>· {entry.songTitle}</span></div>
      <strong className="stage-ranking-points">{entry.score}</strong>
    </div>
  )
}

export function StageStandings({ entries, scoreStyle, showGap }: { entries: LeaderboardEntry[]; scoreStyle: SingerScoreStyle; showGap?: boolean }) {
  const slots = Math.max(1, entries.length)
  const scale = Math.max(1, entries[0]?.score ?? 0)
  return (
    <section className="stage-ranking stage-ranking-manual" aria-label="Current leaderboard"
      data-score-style={scoreStyle} style={rankingTheme(scoreStyle, slots)}>
      <h2>Leaderboard</h2>
      {showGap && entries.length > 1 && <p className="text-center text-sm text-amber-200">
        {entries[0].score === entries[1].score ? 'Tied for first' : `Second place · ${entries[0].score - entries[1].score} points behind`}
      </p>}
      {entries.length ? (
        <div className="stage-ranking-lanes">
          {entries.map((entry, index) => (
            <div key={entry.id} className="stage-ranking-row" style={{ top: `${100 * index / slots}%` }}>
              <div className="stage-ranking-track">
                <div className="stage-ranking-fill" aria-hidden="true" style={{ width: `${100 * entry.score / scale}%` }} />
                <RankingLabel entry={entry} badge={`#${index + 1}`} />
              </div>
            </div>
          ))}
        </div>
      ) : <p className="py-3 text-center text-white">No completed performances yet.</p>}
    </section>
  )
}

export function StageLeaderboard({ result, scoreStyle, battleId }: { result: StageResult; scoreStyle: SingerScoreStyle; battleId?: string }) {
  const reducedMotion = useReducedMotion()
  const [phase, setPhase] = useState<'charge' | 'flight' | 'impact' | 'settled'>('charge')
  const { performance, before, after } = result
  const rank = after.findIndex(entry => entry.id === performance.id) + 1
  const podium = rank === 1

  useEffect(() => {
    let cheering = false
    const flight = reducedMotion ? undefined : window.setTimeout(() => setPhase('flight'), 1050)
    const impact = window.setTimeout(() => {
      if (!reducedMotion) setPhase('impact')
      if (rank > 0) {
        cheering = true
        setStageSound('applause', true)
      }
    }, reducedMotion ? 0 : 1770)
    const settle = reducedMotion ? undefined : window.setTimeout(() => setPhase('settled'), podium ? 3700 : 2670)
    return () => {
      window.clearTimeout(flight)
      window.clearTimeout(impact)
      window.clearTimeout(settle)
      if (cheering) setStageSound('applause', false)
    }
  }, [podium, rank, reducedMotion])

  const revealPhase = reducedMotion ? 'settled' : phase
  const charged = revealPhase === 'charge'
  const flying = revealPhase === 'flight'
  const impacting = revealPhase === 'impact'
  const rows = charged ? before : after
  const slots = Math.max(2, before.length + 1, after.length + (rank ? 1 : 2))
  const limit = Math.max(1, before[0]?.score ?? 0, after[0]?.score ?? 0, performance.score)
  const position = (slot: number) => `${slot * 100 / slots}%`
  const singerSlot = charged ? 0 : rank || after.length + 1

  const label = (entry: LeaderboardEntry, badge: string, scale: number) => (
    <>
      <motion.div className="stage-ranking-fill" aria-hidden="true" initial={false}
        animate={{ width: `${100 * entry.score / scale}%` }} transition={{ duration: flying ? .65 : 0 }} />
      <RankingLabel entry={entry} badge={badge} />
    </>
  )

  return (
    <motion.section className="stage-ranking" aria-label="Performance leaderboard" data-phase={revealPhase}
      data-score-style={scoreStyle} style={rankingTheme(scoreStyle, slots)} exit={{ opacity: 0, transition: { duration: reducedMotion ? 0 : .65 } }}>
      <motion.h2 initial={{ opacity: reducedMotion ? 1 : 0 }} animate={{ opacity: 1 }} transition={{ duration: reducedMotion ? 0 : .46 }}>Leaderboard</motion.h2>
      <div className="stage-ranking-lanes">
        <AnimatePresence>
          {rows.map((entry, index) => entry.id !== performance.id && (
            <motion.div key={entry.id} className="stage-ranking-row" initial={reducedMotion ? false : { opacity: 0 }}
              animate={{ opacity: 1, top: position(index + 1) }}
              exit={{ opacity: 0, x: '10%', transition: { duration: .32 } }}
              transition={{ top: { duration: flying ? .65 : 0, ease: [.18, .8, .26, 1] }, opacity: { duration: reducedMotion ? 0 : .46 } }}>
              <div className="stage-ranking-track">{label(entry, `#${index + 1}`, charged ? Math.max(1, before[0]?.score ?? 0) : limit)}</div>
            </motion.div>
          ))}
        </AnimatePresence>
        <motion.div className="stage-ranking-row stage-ranking-singer" data-rank={rank} initial={false}
          layoutId={!reducedMotion && battleId ? `battle-winner-${battleId}` : undefined}
          animate={{ top: position(singerSlot), x: flying ? ['0%', '12%', '-5%', '0%'] : '0%',
            rotate: flying ? [0, -4, 3, 0] : 0, scale: flying ? [1, 1.12, .98, 1] : 1 }}
          transition={{ duration: flying ? .7 : 0, ease: flying ? 'easeInOut' : 'linear', layout: { duration: .65, ease: 'easeOut' } }}>
          <div className="stage-ranking-track">
            {label(performance, charged || flying ? 'Final' : rank ? `#${rank}` : 'Outside top 20', limit)}
          </div>
          {flying && <div className="stage-ranking-trail" aria-hidden="true">
            {Array.from({ length: 18 }, (_, index) => <i key={index} style={{
              '--spark-left': `${8 + index * 23 % 89}%`, '--spark-delay': `${index * 24}ms`,
              '--spark-rise': `${24 + index * 19 % 92}px`, '--spark-drift': `${(index % 2 ? 1 : -1) * (30 + index * 13 % 75)}px`,
            } as CSSProperties} />)}
          </div>}
          {impacting && rank > 0 && <div className={`stage-ranking-impact${podium ? ' stage-ranking-impact--first' : ''}`} aria-hidden="true">
            <i /><i />{podium && <SparkBurst scoreStyle={scoreStyle} />}
          </div>}
        </motion.div>
      </div>
    </motion.section>
  )
}
