import { AnimatePresence, motion } from 'framer-motion'
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { PartyState } from '../app/useStagePartyMusic'
import './after-party-stage.css'

type Standing = { id: string; singerName: string; songTitle: string; score: number }
type Results = { performances: Standing[]; standings: Standing[]; facts: string[] }
type Cue = { kind: 'leaderboard' | 'fullscreen' | 'podium' | 'fact'; text?: string; id?: string }
const factStorageKey = 'karaoke.stage.afterPartyFacts'
const overlayRotation = ['leaderboard', 'fact', 'podium', 'fact'] as const
const leaderboardPauseMs = 2_000
const leaderboardStillMs = 5_000
const leaderboardPixelsPerSecond = 36

function RollingStandings({ standings, onComplete }: { standings: Standing[]; onComplete: () => void }) {
  const viewportRef = useRef<HTMLDivElement>(null)
  const listRef = useRef<HTMLOListElement>(null)

  useLayoutEffect(() => {
    const viewport = viewportRef.current
    const list = listRef.current
    if (!viewport || !list) return
    let distance = -1
    let animation: Animation | undefined
    let stillTimer: number | undefined
    // Every appearance starts from the top, even after an interrupted overlay.
    list.style.transform = 'translateY(0)'
    const measure = () => {
      const overflow = Math.max(0, list.scrollHeight - viewport.clientHeight)
      if (overflow === distance) return
      distance = overflow
      window.clearTimeout(stillTimer)
      animation?.cancel()
      animation = undefined
      list.style.transform = 'translateY(0)'
      if (!overflow) {
        stillTimer = window.setTimeout(onComplete, leaderboardStillMs)
        return
      }
      const nextAnimation = list.animate([{ transform: 'translateY(0)' }, { transform: `translateY(${-overflow}px)` }], {
        delay: leaderboardPauseMs,
        duration: overflow / leaderboardPixelsPerSecond * 1_000,
        easing: 'linear',
        fill: 'both',
      })
      animation = nextAnimation
      void nextAnimation.finished.then(() => {
        if (animation === nextAnimation) onComplete()
      }, () => undefined)
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(viewport)
    observer.observe(list)
    return () => {
      observer.disconnect()
      window.clearTimeout(stillTimer)
      animation?.cancel()
      list.style.transform = 'translateY(0)'
    }
  }, [onComplete])

  return <div ref={viewportRef} className="after-party-scroll">
    <ol ref={listRef}>{standings.map((entry, index) => <li key={entry.id}>
      <strong>{index + 1}</strong><span>{entry.singerName}<small>{entry.songTitle}</small></span><b>{entry.score}</b>
    </li>)}</ol>
  </div>
}

function readSeen(session: string): Set<string> {
  try {
    const saved = JSON.parse(localStorage.getItem(factStorageKey) ?? 'null') as { session: string; facts: string[] } | null
    return new Set(saved?.session === session ? saved.facts : [])
  } catch { return new Set() }
}

export function AfterPartyStage({ session, viewerId, interval, command, paused }: {
  session: string; viewerId: string; interval: number; command: PartyState['overlay']; paused: boolean
}) {
  const [results, setResults] = useState<Results | null>(null)
  const [cue, setCue] = useState<Cue | null>(null)
  const seen = useRef<Set<string> | null>(null)
  const rotation = useRef(0)
  const commandId = useRef<string | null>(null)
  const count = results?.performances?.length ?? 0
  const finishCue = useCallback(() => setCue(current => current === cue ? null : current), [cue])

  useEffect(() => {
    const lifetime = new AbortController()
    let timer: number | undefined
    const load = async () => {
      try {
        const query = new URLSearchParams({ view: 'results', session })
        const response = await fetch(`/api/party-music?${query}`, { cache: 'no-store', headers: { 'x-karaoke-viewer': viewerId }, signal: AbortSignal.any([lifetime.signal, AbortSignal.timeout(6000)]) })
        if (!response.ok) throw new Error('After-party results unavailable')
        const next = await response.json() as Results
        if (!lifetime.signal.aborted) setResults(next)
      } catch {
        if (!lifetime.signal.aborted) timer = window.setTimeout(load, 5000)
      }
    }
    void load()
    return () => { lifetime.abort(); window.clearTimeout(timer) }
  }, [session, viewerId])

  useEffect(() => {
    if (paused || !command || commandId.current === command.id) return
    const timer = window.setTimeout(() => {
      commandId.current = command.id
      setCue(command.kind === 'hide' ? null : { kind: command.kind, id: command.id })
    }, 0)
    return () => window.clearTimeout(timer)
  }, [command, paused])

  useEffect(() => {
    if (paused) {
      const timer = window.setTimeout(() => setCue(null), 0)
      return () => window.clearTimeout(timer)
    }
    if (!results) return
    if (cue) {
      const leaderboard = cue.kind === 'leaderboard' || cue.kind === 'fullscreen'
      if (leaderboard && count) return
      const timer = window.setTimeout(finishCue, leaderboard ? leaderboardStillMs : 10_000)
      return () => window.clearTimeout(timer)
    }
    if (!count) return
    const timer = window.setTimeout(() => {
      const played = seen.current ??= readSeen(session)
      const fact = results.facts.find(text => !played.has(text))
      let kind = overlayRotation[rotation.current++ % overlayRotation.length]
      if (kind === 'fact' && !fact) kind = overlayRotation[rotation.current++ % overlayRotation.length]
      if (kind === 'fact' && fact) {
        played.add(fact)
        try { localStorage.setItem(factStorageKey, JSON.stringify({ session, facts: [...played] })) } catch { /* Playback can run without storage. */ }
        setCue({ kind: 'fact', text: fact })
      } else if (kind !== 'fact') setCue({ kind })
    }, interval * 1000 + (rotation.current ? 450 : 0))
    return () => window.clearTimeout(timer)
  }, [count, cue, finishCue, interval, paused, results, session])

  return <AnimatePresence mode="wait">
    {!paused && cue && results && <motion.section key={cue.id ?? cue.kind} className={`after-party-overlay after-party-${cue.kind}`}
      aria-label="After-party results" initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.45 }}>
      {cue.kind === 'fact' ? <><h2>Mic Drop</h2><p>{cue.text}</p></> : cue.kind === 'podium' ? <>
        <h2>Tonight’s Podium</h2>
        <div className="after-party-medals">{results.standings.slice(0, 3).map((entry, index) => <motion.div key={entry.id}
          initial={{ y: 120, opacity: 0, scale: 0.65 }} animate={{ y: 0, opacity: 1, scale: 1 }} transition={{ type: 'spring', delay: 0.3 * (2 - index), stiffness: 180, damping: 12 }}>
          <strong>{['🥇', '🥈', '🥉'][index]}</strong><span>{entry.singerName}</span><small>{entry.score} points</small>
        </motion.div>)}</div>
      </> : <>
        <h2>Tonight’s Leaderboard</h2>
        {count ? <RollingStandings standings={results.performances} onComplete={finishCue} /> : <p>No completed performances yet.</p>}
      </>}
    </motion.section>}
  </AnimatePresence>
}

export function EncoreEffects({ singerName }: { singerName: string }) {
  return <div className="encore-effects" aria-hidden="true">
    <div className="encore-banner"><small>Winner’s Encore</small><strong>{singerName}</strong></div>
    {Array.from({ length: 4 }, (_, beam) => <i className="encore-beam" key={`beam-${beam}`} style={{ left: `${beam * 31 + 4}%`, animationDelay: `${beam * -1.7}s` }} />)}
    {Array.from({ length: 12 }, (_, burst) => <div className="encore-firework" key={burst}
      style={{ left: `${burst % 2 === 0 ? 9 + (burst % 3) * 5 : 91 - (burst % 3) * 5}%`, top: `${17 + (burst % 4) * 13}%` }}>
      {Array.from({ length: 10 }, (_, spark) => <i key={spark} style={{ rotate: `${spark * 36}deg`, animationDelay: `${burst * -0.79}s` }} />)}
    </div>)}
  </div>
}
