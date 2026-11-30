import { useEffect, useMemo, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { getNowPlaying } from '../state/reducer'
import { useKaraokeActions, useKaraokeState } from '../state/store'
import { REACTIONS } from '../state/types'
import { getTheme } from '../theme/getTheme'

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

type Spotlight = {
  id: string
  hue: number
  leftPct: number
  widthPct: number
  blurPx: number
  rotateFrom: number
  rotateTo: number
  swayFrom: number
  swayTo: number
  durationSec: number
}

function floatyId() {
  return `f_${Math.random().toString(16).slice(2)}_${Date.now().toString(16)}`
}

function clampPct(value: number) {
  return Math.max(0, Math.min(100, value))
}

function makeSpotlights(): Spotlight[] {
  const base = [15, 35, 60, 82]
  return base.map((leftPct, idx) => {
    const hue = Math.floor(Math.random() * 360)
    const widthPct = 22 + Math.random() * 22
    const blurPx = 30 + Math.random() * 40
    const rotateFrom = -18 + Math.random() * 22
    const rotateTo = -18 + Math.random() * 22
    const sway = 22 + Math.random() * 28
    const durationSec = 7 + Math.random() * 7

    return {
      id: `s_${idx}`,
      hue,
      leftPct,
      widthPct,
      blurPx,
      rotateFrom,
      rotateTo,
      swayFrom: -sway,
      swayTo: sway,
      durationSec,
    }
  })
}

function loadYouTubeIFrameApi(): Promise<any> {
  const existing = (window as any).YT
  if (existing && existing.Player) return Promise.resolve(existing)

  const w = window as any
  w.__ytApiPromise = w.__ytApiPromise ??
    new Promise((resolve) => {
      const tag = document.createElement('script')
      tag.src = 'https://www.youtube.com/iframe_api'
      document.head.appendChild(tag)

      w.onYouTubeIframeAPIReady = () => resolve(w.YT)
    })

  return w.__ytApiPromise
}

export function VideoPage() {
  useEffect(() => {
    document.title = 'Karaoke (video)'
  }, [])

  const state = useKaraokeState()
  const { dispatch } = useKaraokeActions()
  const nowPlaying = useMemo(() => getNowPlaying(state), [state])

  const theme = useMemo(() => getTheme(state.themeId), [state.themeId])

  const leader = state.leaderboard.length ? state.leaderboard[0] : null
  const leaderScore = leader?.score ?? 0
  const currentScore = Math.max(state.score, 0)

  const denom = Math.max(leaderScore, currentScore, 1)
  const leaderBar = clampPct((leaderScore / denom) * 100)
  const currentBar = clampPct((currentScore / denom) * 100)

  const currentSingerName = nowPlaying.entry?.singerName ?? ''
  const leaderSingerName = leader?.singerName ?? ''
  const leaderSongTitle = leader?.songTitle ?? ''

  const showLeader = leaderScore > 0 && leaderSingerName.trim().length > 0
  const leaderLabel = leaderSongTitle.trim() ? `${leaderSingerName} • ${leaderSongTitle}` : leaderSingerName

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

  const [spotlights, setSpotlights] = useState<Spotlight[]>(() => makeSpotlights())

  // Prune old floaties defensively (prevents rare "stuck" items).
  useEffect(() => {
    const t = window.setInterval(() => {
      const now = Date.now()
      setFloaties((cur) => cur.filter((f) => now - f.createdAt < f.durationMs + 1500))
    }, 2000)

    return () => window.clearInterval(t)
  }, [])

  // Idle pulsing: randomly between 0.5% and 5%.
  // Nervous: shorter and random intervals.
  useEffect(() => {
    if (state.isPlaying) return

    let cancelled = false
    let t: number | undefined

    const tick = () => {
      if (cancelled) return
      setIdlePulsePct(0.5 + Math.random() * 4.5)
      t = window.setTimeout(tick, 130 + Math.random() * 320)
    }

    tick()

    return () => {
      cancelled = true
      if (t) window.clearTimeout(t)
    }
  }, [state.isPlaying])

  // Refresh spotlight movement/colors while idle.
  useEffect(() => {
    if (state.isPlaying) return
    const t = window.setInterval(() => setSpotlights(makeSpotlights()), 6500)
    return () => window.clearInterval(t)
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
        leftPct: 6 + Math.random() * 88,
        size: 18 + Math.random() * 28,
        opacity: 0.7 + Math.random() * 0.25,
        rise: 280,
        durationMs: 5200,
        createdAt: Date.now(),
      }

      setFloaties((cur) => [...cur.slice(-30), floaty])

      window.setTimeout(() => {
        setFloaties((cur) => cur.filter((b) => b.id !== floaty.id))
      }, floaty.durationMs + 200)
    }, 760)

    return () => window.clearInterval(t)
  }, [state.isPlaying])

  const youtubeId = nowPlaying.song?.youtubeId

  const playerHostRef = useRef<HTMLDivElement | null>(null)
  const playerRef = useRef<any>(null)
  const lastVideoIdRef = useRef<string | null>(null)

  // Initialize player once.
  useEffect(() => {
    let cancelled = false

    const init = async () => {
      if (!playerHostRef.current) return
      if (playerRef.current) return

      const YT = await loadYouTubeIFrameApi()
      if (cancelled) return

      playerRef.current = new YT.Player(playerHostRef.current, {
        height: '100%',
        width: '100%',
        host: 'https://www.youtube-nocookie.com',
        playerVars: {
          autoplay: 1,
          controls: 0,
          rel: 0,
          modestbranding: 1,
          playsinline: 1,
          enablejsapi: 1,
          origin: window.location.origin,
        },
        events: {
          onReady: () => {
            try {
              playerRef.current?.mute()
            } catch {
              // ignore
            }
          },
          onStateChange: (ev: any) => {
            // 0 = ended
            if (ev?.data === 0) {
              dispatch({ type: 'playback.stop' })
            }
          },
        },
      })
    }

    void init()

    return () => {
      cancelled = true
    }
  }, [dispatch])

  // Keep player in sync with state.
  useEffect(() => {
    const player = playerRef.current
    if (!player) return

    try {
      if (!youtubeId) {
        player.stopVideo?.()
        return
      }

      // Ensure correct video is loaded when a new song starts.
      if (state.isPlaying) {
        if (lastVideoIdRef.current !== youtubeId) {
          lastVideoIdRef.current = youtubeId
          player.loadVideoById?.(youtubeId)
        } else {
          player.playVideo?.()
        }

        if (unmuted) player.unMute?.()
        else player.mute?.()
      } else {
        player.stopVideo?.()
      }
    } catch {
      // ignore
    }
  }, [state.isPlaying, unmuted, youtubeId])

  const effectiveCurrentBar = state.isPlaying ? currentBar : idlePulsePct

  return (
    <div className="relative min-h-screen bg-black">
      {/* Video layer */}
      <div className="absolute inset-0">
        <div ref={playerHostRef} className="h-full w-full" />
      </div>

      {/* Welcome image overlay (idle). Fades out before video shows. */}
      <motion.div
        className="pointer-events-none absolute inset-0 z-10"
        animate={{ opacity: state.isPlaying ? 0 : 1 }}
        transition={{ duration: 0.9, ease: 'easeInOut' }}
        style={{
          backgroundColor: 'black',
          backgroundImage: theme.welcomeImageUrl ? `url(${theme.welcomeImageUrl})` : 'none',
          backgroundRepeat: 'no-repeat',
          backgroundPosition: 'center top',
          backgroundSize: '100% auto',
        }}
      />

      {/* Spotlights (idle only) */}
      {!state.isPlaying && (
        <div className="pointer-events-none absolute inset-0 z-20 overflow-hidden">
          {spotlights.map((s) => (
            <motion.div
              key={s.id}
              className="absolute -top-24 h-[28rem]"
              style={{
                left: `${s.leftPct}%`,
                width: `${s.widthPct}%`,
                filter: `blur(${s.blurPx}px)`,
                transformOrigin: 'top center',
                background: `radial-gradient(ellipse at top, hsla(${s.hue}, 100%, 70%, 0.35) 0%, transparent 70%)`,
                mixBlendMode: 'screen',
              }}
              animate={{ x: [s.swayFrom, s.swayTo, s.swayFrom], rotate: [s.rotateFrom, s.rotateTo, s.rotateFrom] }}
              transition={{ duration: s.durationSec, repeat: Infinity, ease: 'easeInOut' }}
            />
          ))}
        </div>
      )}

      {/* Bubbles (idle) + emoji floaties (reactions) */}
      <div className="pointer-events-none absolute inset-0 z-30 overflow-hidden">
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
                    borderColor: `hsla(${b.hue ?? 200}, 95%, 85%, 0.65)`,
                    backgroundColor: `hsla(${b.hue ?? 200}, 95%, 65%, 0.26)`,
                    backgroundImage: `radial-gradient(circle at 30% 30%, rgba(255,255,255,0.45), transparent 55%), radial-gradient(circle at 70% 70%, hsla(${b.hue ?? 200}, 95%, 70%, 0.30), transparent 60%)`,
                    boxShadow: `0 0 34px hsla(${b.hue ?? 200}, 95%, 70%, 0.45)`,
                    backdropFilter: 'blur(2px)',
                  }}
                />
              )}
            </motion.div>
          ))}
        </AnimatePresence>
      </div>

      {/* Two-bar overlay */}
      <div className="pointer-events-none absolute inset-x-0 top-8 z-40">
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
                transition={{ type: 'spring', stiffness: 280, damping: 22 }}
              />

              {/* Left-edge eager pulse (only when idle) */}
              {!state.isPlaying && (
                <motion.div
                  className="absolute inset-y-0 left-0 w-20 bg-gradient-to-r from-white/20 to-transparent"
                  animate={{ opacity: [0.25, 0.75, 0.25] }}
                  transition={{ duration: 0.95, repeat: Infinity, ease: 'easeInOut' }}
                />
              )}

              {/* Shimmer gets stronger as score rises */}
              <motion.div
                className="absolute inset-0"
                style={{
                  background:
                    'linear-gradient(120deg, transparent 0%, rgba(255,255,255,0.5) 50%, transparent 100%)',
                  opacity: state.isPlaying ? Math.min(0.65, 0.12 + currentScore / 120) : 0.28,
                }}
                animate={{ x: ['-70%', '140%'] }}
                transition={{ duration: state.isPlaying ? 2.0 : 3.0, repeat: Infinity, ease: 'linear' }}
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
