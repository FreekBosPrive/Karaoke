import { useEffect, useMemo, useRef, useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { useKaraokeState } from '../state/store'
import { getHighScore, getNowPlaying } from '../state/reducer'
import { REACTIONS } from '../state/types'

type Bubble = {
  id: string
  emoji: string
  leftPct: number
  size: number
}

function bubbleId() {
  return `b_${Math.random().toString(16).slice(2)}_${Date.now().toString(16)}`
}

export function VideoPage() {
  useEffect(() => {
    document.title = 'Karaoke (video)'
  }, [])

  const state = useKaraokeState()
  const nowPlaying = useMemo(() => getNowPlaying(state), [state])
  const highScore = useMemo(() => getHighScore(state), [state])

  const [bubbles, setBubbles] = useState<Bubble[]>([])
  const lastScoreRef = useRef<number>(state.score)
  const [celebrate, setCelebrate] = useState(false)

  useEffect(() => {
    const prev = lastScoreRef.current
    lastScoreRef.current = state.score

    // Celebrate the first time we cross above the leaderboard #1.
    if (state.isPlaying && prev <= highScore && state.score > highScore && highScore > 0) {
      setCelebrate(true)
      const t = setTimeout(() => setCelebrate(false), 5000)
      return () => clearTimeout(t)
    }

    return undefined
  }, [state.isPlaying, state.score, highScore])

  // Local-only bubble spawner for the demo:
  // whenever score changes, spawn a bubble.
  useEffect(() => {
    if (!state.isPlaying) return

    const bubble: Bubble = {
      id: bubbleId(),
      emoji: REACTIONS[Math.floor(Math.random() * REACTIONS.length)].emoji,
      leftPct: 10 + Math.random() * 80,
      size: 22 + Math.random() * 24,
    }

    setBubbles((cur) => [...cur.slice(-30), bubble])

    const t = setTimeout(() => {
      setBubbles((cur) => cur.filter((b) => b.id !== bubble.id))
    }, 2400)

    return () => clearTimeout(t)
  }, [state.score, state.isPlaying])

  const denom = Math.max(highScore, state.score, 1)
  const leaderBar = Math.min(100, (highScore / denom) * 100)
  const currentBar = Math.min(100, (Math.max(state.score, 0) / denom) * 100)

  const youtubeId = nowPlaying.song?.youtubeId ?? 'xFrGuyw1V8s'

  return (
    <div className="relative min-h-screen bg-black">
      <div className="absolute inset-0">
        <iframe
          className="h-full w-full"
          src={`https://www.youtube.com/embed/${youtubeId}?autoplay=1&controls=0&rel=0&modestbranding=1`}
          title="Karaoke video"
          allow="autoplay; encrypted-media"
          allowFullScreen
        />
      </div>

      <div className="pointer-events-none absolute inset-0 z-20 overflow-hidden">
        <AnimatePresence>
          {bubbles.map((b) => (
            <motion.div
              key={b.id}
              className="absolute bottom-6"
              style={{ left: `${b.leftPct}%`, fontSize: b.size }}
              initial={{ opacity: 0, y: 0, scale: 0.8 }}
              animate={{ opacity: 1, y: -240, scale: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 2.4, ease: 'easeOut' }}
            >
              {b.emoji}
            </motion.div>
          ))}
        </AnimatePresence>
      </div>

      <div className="relative z-10">
        <div className="mx-auto max-w-5xl px-4 py-6">
          <div className="rounded-2xl border border-white/10 bg-black/40 p-5 backdrop-blur">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="text-xs uppercase tracking-widest text-white/50">Now Playing</div>
                <div className="mt-2 truncate text-lg font-semibold">
                  {nowPlaying.song ? `${nowPlaying.song.artist} — ${nowPlaying.song.title}` : 'Waiting…'}
                </div>
                <div className="truncate text-sm text-white/60">
                  {nowPlaying.entry ? `Singer: ${nowPlaying.entry.singerName}` : 'No singer yet'}
                </div>
              </div>

              <div className="text-right">
                <div className="text-xs uppercase tracking-widest text-white/50">Score</div>
                <div className="mt-1 text-4xl font-black tracking-tight">{state.isPlaying ? state.score : '—'}</div>
                <div className="text-sm text-white/60">High: {highScore}</div>
              </div>
            </div>

            <div className="mt-4 space-y-3">
              <div>
                <div className="mb-1 text-xs uppercase tracking-widest text-white/50">Leader</div>
                <div className="h-3 overflow-hidden rounded-full bg-white/10">
                  <motion.div
                    className="h-full bg-gradient-to-r from-sky-400 to-emerald-400"
                    animate={{ width: `${leaderBar}%` }}
                    transition={{ type: 'spring', stiffness: 220, damping: 30 }}
                  />
                </div>
              </div>

              <div>
                <div className="mb-1 text-xs uppercase tracking-widest text-white/50">Current singer</div>
                <div className="h-4 overflow-hidden rounded-full bg-white/10">
                  <motion.div
                    className={`h-full bg-gradient-to-r ${
                      state.score > highScore
                        ? 'from-fuchsia-400 via-rose-400 to-amber-300'
                        : 'from-fuchsia-500 to-indigo-400'
                    }`}
                    animate={{ width: `${currentBar}%` }}
                    transition={{ type: 'spring', stiffness: 260, damping: 24 }}
                  />
                </div>
              </div>
            </div>

            <AnimatePresence>
              {celebrate && (
                <motion.div
                  className="mt-5 rounded-2xl border border-fuchsia-400/30 bg-fuchsia-500/10 p-4 text-center"
                  initial={{ opacity: 0, scale: 0.9 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.95 }}
                >
                  <div className="text-xs uppercase tracking-widest text-white/60">New high score!</div>
                  <div className="mt-1 text-2xl font-black">🔥 BOOM 🔥</div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>
      </div>
    </div>
  )
}
