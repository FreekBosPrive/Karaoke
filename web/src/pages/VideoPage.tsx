import { useEffect, useMemo, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { getNowPlaying } from '../state/reducer'
import { useKaraokeState } from '../state/store'
import { REACTIONS } from '../state/types'

type Floaty = {
  id: string
  kind: 'bubble' | 'emoji'
  emoji?: string
  leftPct: number
  size: number
  opacity: number
  rise: number
  durationMs: number
  createdAt: number
  hue?: number
}

function floatyId() {
  return `f_${Math.random().toString(16).slice(2)}_${Date.now().toString(16)}`
}

function clampPct(value: number) {
  return Math.max(0, Math.min(100, value))
}

export function VideoPage() {
  useEffect(() => {
    document.title = 'Karaoke (video)'
  }, [])

  const state = useKaraokeState()
  const nowPlaying = useMemo(() => getNowPlaying(state), [state])

  const leader = state.leaderboard.length ? state.leaderboard[0] : null
  const leaderScore = leader?.score ?? 0
  const currentScore = Math.max(state.score, 0)

  const denom = Math.max(leaderScore, currentScore, 1)
  const leaderBar = clampPct((leaderScore / denom) * 100)
  const currentBar = clampPct((currentScore / denom) * 100)

  const currentSingerName = nowPlaying.entry?.singerName ?? ''
  const leaderSingerName = leader?.singerName ?? ''
  const leaderSongTitle = leader?.songTitle ?? ''

  // Autoplay audio can be blocked unless there's a user gesture.
  // Start muted; unmute after first pointer interaction (no UI).
  const [unmuted, setUnmuted] = useState(false)
  useEffect(() => {
    if (unmuted) return

    const onFirstPointer = () => setUnmuted(true)
    window.addEventListener('pointerdown', onFirstPointer, { once: true })
    return () => window.removeEventListener('pointerdown', onFirstPointer)
  }, [unmuted])

  const [floaties, setFloaties] = useState<Floaty[]>([])
  const [idlePulsePct, setIdlePulsePct] = useState(2)
  const lastReactionIdRef = useRef<string | null>(null)

  // Prune old floaties defensively (prevents rare "stuck" items).
  useEffect(() => {
    const t = window.setInterval(() => {
      const now = Date.now()
      setFloaties((cur) => cur.filter((f) => now - f.createdAt < f.durationMs + 1500))
    }, 2000)

    return () => window.clearInterval(t)
  }, [])

  // Idle pulsing: randomly between 0.5% and 5%.
  // More nervous: shorter and random intervals.
  useEffect(() => {
    if (state.isPlaying) return

    let cancelled = false
    let t: number | undefined

    const tick = () => {
      if (cancelled) return
      setIdlePulsePct(0.5 + Math.random() * 4.5)
      t = window.setTimeout(tick, 180 + Math.random() * 420)
    }

    tick()

    return () => {
      cancelled = true
      if (t) window.clearTimeout(t)
    }
  }, [state.isPlaying])

  // Emoji floaties: only when people actually tap an emoji.
  useEffect(() => {
    if (!state.isPlaying) return
    if (!state.lastReaction) return

    if (lastReactionIdRef.current === state.lastReaction.id) return
    lastReactionIdRef.current = state.lastReaction.id

    const reaction = REACTIONS.find((r) => r.key === state.lastReaction?.emoji)
    if (!reaction) return

    const floaty: Floaty = {
      id: floatyId(),
      kind: 'emoji',
      emoji: reaction.emoji,
      leftPct: 10 + Math.random() * 80,
      size: 30 + Math.random() * 26,
      opacity: 1,
      rise: 320,
      durationMs: 2400,
      createdAt: Date.now(),
    }

    setFloaties((cur) => [...cur.slice(-40), floaty])

    const t = window.setTimeout(() => {
      setFloaties((cur) => cur.filter((b) => b.id !== floaty.id))
    }, floaty.durationMs + 200)

    return () => window.clearTimeout(t)
  }, [state.isPlaying, state.lastReaction])

  // Idle bubbles: gentle, low-energy movement.
  useEffect(() => {
    if (state.isPlaying) return

    const t = window.setInterval(() => {
      const hue = Math.floor(Math.random() * 360)
      const floaty: Floaty = {
        id: floatyId(),
        kind: 'bubble',
        hue,
        leftPct: 8 + Math.random() * 84,
        size: 14 + Math.random() * 22,
        opacity: 0.55 + Math.random() * 0.25,
        rise: 260,
        durationMs: 5200,
        createdAt: Date.now(),
      }

      setFloaties((cur) => [...cur.slice(-30), floaty])

      window.setTimeout(() => {
        setFloaties((cur) => cur.filter((b) => b.id !== floaty.id))
      }, floaty.durationMs + 200)
    }, 850)

    return () => window.clearInterval(t)
  }, [state.isPlaying])

  const youtubeId = nowPlaying.song?.youtubeId
  const embedUrl = useMemo(() => {
    if (!youtubeId) return null

    const params = new URLSearchParams({
      autoplay: '1',
      controls: '0',
      rel: '0',
      modestbranding: '1',
      playsinline: '1',
      mute: unmuted ? '0' : '1',
    })

    // Some environments behave better with an explicit origin.
    try {
      params.set('origin', window.location.origin)
    } catch {
      // ignore
    }

    return `https://www.youtube-nocookie.com/embed/${youtubeId}?${params.toString()}`
  }, [youtubeId, unmuted])

  const showLeader = leaderScore > 0 && leaderSingerName.trim().length > 0
  const leaderLabel = leaderSongTitle.trim()
    ? `${leaderSingerName} • ${leaderSongTitle}`
    : leaderSingerName

  const effectiveCurrentBar = state.isPlaying ? currentBar : idlePulsePct

  return (
    <div className="relative min-h-screen bg-black">
      <div className="absolute inset-0">
        {embedUrl ? (
          <iframe
            key={embedUrl}
            className="h-full w-full"
            src={embedUrl}
            title="Karaoke video"
            allow="autoplay; encrypted-media; fullscreen; picture-in-picture"
            referrerPolicy="strict-origin-when-cross-origin"
            allowFullScreen
          />
        ) : (
          <div className="h-full w-full bg-black" />
        )}
      </div>

      {/* Gentle background movement near the bars */}
      <div className="pointer-events-none absolute inset-0 z-10 overflow-hidden">
        <motion.div
          className="absolute -top-52 left-1/4 h-96 w-96 rounded-full bg-fuchsia-500/10 blur-3xl"
          animate={{ x: [-120, 120, -120], y: [0, 40, 0] }}
          transition={{ duration: 18, repeat: Infinity, ease: 'easeInOut' }}
        />
        <motion.div
          className="absolute -top-64 right-1/4 h-[28rem] w-[28rem] rounded-full bg-sky-400/10 blur-3xl"
          animate={{ x: [140, -140, 140], y: [0, -30, 0] }}
          transition={{ duration: 22, repeat: Infinity, ease: 'easeInOut' }}
        />
      </div>

      {/* Bubbles (idle) + emoji floaties (reactions) */}
      <div className="pointer-events-none absolute inset-0 z-20 overflow-hidden">
        <AnimatePresence>
          {floaties.map((b) => (
            <motion.div
              key={b.id}
              className="absolute bottom-6"
              style={{ left: `${b.leftPct}%`, opacity: b.opacity }}
              initial={{ opacity: 0, y: 0, scale: 0.9 }}
              animate={{ opacity: b.opacity, y: -b.rise, scale: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: b.durationMs / 1000, ease: 'easeOut' }}
            >
              {b.kind === 'emoji' ? (
                <div style={{ fontSize: b.size }}>{b.emoji}</div>
              ) : (
                <div
                  className="rounded-full border"
                  style={{
                    width: b.size,
                    height: b.size,
                    borderColor: `hsla(${b.hue ?? 200}, 90%, 80%, 0.55)`,
                    backgroundColor: `hsla(${b.hue ?? 200}, 80%, 60%, 0.16)`,
                    backgroundImage: `radial-gradient(circle at 30% 30%, rgba(255,255,255,0.35), transparent 55%), radial-gradient(circle at 70% 70%, hsla(${b.hue ?? 200}, 90%, 70%, 0.22), transparent 60%)`,
                    boxShadow: `0 0 26px hsla(${b.hue ?? 200}, 90%, 70%, 0.28)`,
                    backdropFilter: 'blur(2px)',
                  }}
                />
              )}
            </motion.div>
          ))}
        </AnimatePresence>
      </div>

      {/* Two-bar overlay */}
      <div className="pointer-events-none absolute inset-x-0 top-8 z-30">
        <div className="mx-auto w-full max-w-5xl px-4">
          <div className="space-y-3">
            {showLeader && (
              <div className="relative h-10 overflow-hidden rounded-full bg-white/10">
                <motion.div
                  className="absolute inset-y-0 left-0 rounded-full bg-gradient-to-r from-sky-400 to-emerald-400"
                  animate={{ width: `${leaderBar}%` }}
                  transition={{ type: 'spring', stiffness: 220, damping: 30 }}
                />
                <motion.div
                  className="absolute inset-0 opacity-30"
                  style={{
                    background:
                      'linear-gradient(120deg, transparent 0%, rgba(255,255,255,0.35) 50%, transparent 100%)',
                  }}
                  animate={{ x: ['-60%', '120%'] }}
                  transition={{ duration: 3.5, repeat: Infinity, ease: 'linear' }}
                />
                <div className="relative z-10 flex h-full items-center px-5 text-lg font-extrabold tracking-tight text-white drop-shadow">
                  {leaderLabel}
                </div>
              </div>
            )}

            <div className="relative h-12 overflow-hidden rounded-full bg-white/10">
              <motion.div
                className={`absolute inset-y-0 left-0 rounded-full bg-gradient-to-r ${
                  state.isPlaying && currentScore > leaderScore
                    ? 'from-fuchsia-400 via-rose-400 to-amber-300'
                    : 'from-fuchsia-500 to-indigo-400'
                }`}
                animate={{ width: `${effectiveCurrentBar}%` }}
                transition={{ type: 'spring', stiffness: 260, damping: 24 }}
              />

              {/* Left-edge eager pulse (only when idle) */}
              {!state.isPlaying && (
                <motion.div
                  className="absolute inset-y-0 left-0 w-20 bg-gradient-to-r from-white/20 to-transparent"
                  animate={{ opacity: [0.25, 0.6, 0.25] }}
                  transition={{ duration: 1.25, repeat: Infinity, ease: 'easeInOut' }}
                />
              )}

              {/* Shimmer gets stronger as score rises */}
              <motion.div
                className="absolute inset-0"
                style={{
                  background:
                    'linear-gradient(120deg, transparent 0%, rgba(255,255,255,0.5) 50%, transparent 100%)',
                  opacity: state.isPlaying ? Math.min(0.65, 0.12 + currentScore / 120) : 0.22,
                }}
                animate={{ x: ['-70%', '140%'] }}
                transition={{ duration: state.isPlaying ? 2.2 : 3.6, repeat: Infinity, ease: 'linear' }}
              />

              <div className="relative z-10 flex h-full items-center px-5 text-xl font-black tracking-tight text-white drop-shadow">
                {currentSingerName}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
