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
  drift?: number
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
  opacity: number
  lampPulseSec: number
}

type Spark = {
  id: string
  x: number
  y: number
  dx: number
  dy: number
  durationMs: number
  hue: number
  width: number
  height: number
  rotate: number
}

function floatyId() {
  return `f_${Math.random().toString(16).slice(2)}_${Date.now().toString(16)}`
}

function clampPct(value: number) {
  return Math.max(0, Math.min(100, value))
}

function makeSpotlights(): Spotlight[] {
  const base = [14, 36, 60, 84]
  return base.map((leftPct, idx) => {
    const hue = Math.floor(Math.random() * 360)
    const widthPct = 34 + Math.random() * 26
    const blurPx = 10 + Math.random() * 18
    const rotateFrom = -26 + Math.random() * 52
    const rotateTo = -26 + Math.random() * 52
    const sway = 34 + Math.random() * 44
    const durationSec = 5.5 + Math.random() * 6.5
    const opacity = 0.6 + Math.random() * 0.25
    const lampPulseSec = 1.6 + Math.random() * 1.8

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
      opacity,
      lampPulseSec,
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


  const isBeatingLeader = state.isPlaying && leaderScore > 0 && currentScore > leaderScore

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

  const currentBarHostRef = useRef<HTMLDivElement | null>(null)

  const [sparks, setSparks] = useState<Spark[]>([])
  const [breakthroughAt, setBreakthroughAt] = useState<number | null>(null)
  const wasBeatingLeaderRef = useRef(false)

  const isBreakthrough = breakthroughAt !== null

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
  // They should drift all the way off-screen (no mid-air stopping).
  useEffect(() => {
    if (state.isPlaying) return

    const t = window.setInterval(() => {
      const hue = Math.floor(Math.random() * 360)
      const viewH = Math.max(window.innerHeight, 720)

      const floaty: Floaty = {
        id: floatyId(),
        kind: 'bubble',
        hue,
        leftPct: 6 + Math.random() * 88,
        size: 18 + Math.random() * 30,
        opacity: 0.72 + Math.random() * 0.25,
        rise: viewH + 260,
        drift: -60 + Math.random() * 120,
        durationMs: 8200,
        createdAt: Date.now(),
      }

      setFloaties((cur) => [...cur.slice(-36), floaty])

      window.setTimeout(() => {
        setFloaties((cur) => cur.filter((b) => b.id !== floaty.id))
      }, floaty.durationMs + 400)
    }, 640)

    return () => window.clearInterval(t)
  }, [state.isPlaying])


  // Soundbarrier moment: when the singer crosses the leader score.
  useEffect(() => {
    if (!state.isPlaying) {
      wasBeatingLeaderRef.current = false
      setBreakthroughAt(null)
      setSparks([])
      return
    }

    const nowBeating = leaderScore > 0 && currentScore > leaderScore
    const wasBeating = wasBeatingLeaderRef.current
    wasBeatingLeaderRef.current = nowBeating

    if (wasBeating || !nowBeating) {
      if (wasBeating && !nowBeating) {
        setBreakthroughAt(null)
      }
      return
    }

    const at = Date.now()
    setBreakthroughAt(at)

    const rect = currentBarHostRef.current?.getBoundingClientRect()
    const widthPct = state.isPlaying ? currentBar : idlePulsePct
    const startX = rect ? rect.left + (rect.width * widthPct) / 100 : window.innerWidth * 0.6
    const startY = rect ? rect.top + rect.height / 2 : 96

    const burst: Spark[] = Array.from({ length: 22 }).map((_, idx) => {
      const hue = (280 + Math.random() * 80) % 360
      const dx = 60 + Math.random() * 180
      const dy = -120 + Math.random() * 240
      const durationMs = 520 + Math.random() * 620
      const width = 16 + Math.random() * 18
      const height = 3 + Math.random() * 3
      const rotate = -35 + Math.random() * 70

      return {
        id: `sp_${at}_${idx}`,
        x: startX,
        y: startY,
        dx,
        dy,
        durationMs,
        hue,
        width,
        height,
        rotate,
      }
    })

    setSparks((cur) => [...cur.slice(-40), ...burst])

    const t = window.setTimeout(() => {
      setBreakthroughAt((cur) => (cur === at ? null : cur))
      setSparks((cur) => cur.filter((s) => !s.id.startsWith(`sp_${at}_`)))
    }, 1400)

    return () => window.clearTimeout(t)
  }, [currentScore, currentBar, idlePulsePct, leaderScore, state.isPlaying])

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
      <div className="absolute inset-0 z-0">
        <div ref={playerHostRef} className="h-full w-full" />
      </div>

      {/* Welcome image overlay (idle). Fades out before video shows. */}
      <motion.div
        className="pointer-events-none absolute inset-0 z-10"
        animate={{ opacity: state.isPlaying ? 0 : 1 }}
        transition={{ duration: 0.9, ease: 'easeInOut' }}
        style={{
          backgroundColor: 'black',
          backgroundImage: `url(${theme.welcomeImageUrl ?? '/images/karaoke-party-welcome.png'})`,
          backgroundRepeat: 'no-repeat',
          backgroundPosition: 'center center',
          backgroundSize: '100% auto',
        }}
      />

      {/* Spotlights (idle only) */}
      {!state.isPlaying && (
        <div className="pointer-events-none absolute inset-0 z-20 overflow-hidden">
          {spotlights.map((s) => (
            <motion.div
              key={s.id}
              className="absolute -top-40 h-[52rem]"
              style={{
                left: `${s.leftPct}%`,
                width: `${s.widthPct}%`,
                filter: `blur(${s.blurPx}px)`,
                transformOrigin: 'top center',
                clipPath: 'polygon(50% 0%, 0% 100%, 100% 100%)',
                background: `linear-gradient(to bottom, hsla(${s.hue}, 100%, 75%, ${s.opacity}) 0%, hsla(${s.hue}, 100%, 70%, ${s.opacity * 0.35}) 28%, transparent 85%)`,
                mixBlendMode: 'screen',
                opacity: 0.95,
              }}
              animate={{ x: [s.swayFrom, s.swayTo, s.swayFrom], rotate: [s.rotateFrom, s.rotateTo, s.rotateFrom] }}
              transition={{ duration: s.durationSec, repeat: Infinity, ease: 'easeInOut' }}
            />
          ))}

          {spotlights.map((s) => (
            <motion.div
              key={`${s.id}_lamp`}
              className="absolute -top-4 h-20 w-20 rounded-full"
              style={{
                left: `${s.leftPct + s.widthPct / 2 - 2}%`,
                background: `radial-gradient(circle, hsla(${s.hue}, 100%, 85%, 0.95) 0%, hsla(${s.hue}, 100%, 75%, 0.55) 35%, transparent 70%)`,
                filter: 'blur(1px)',
                mixBlendMode: 'screen',
              }}
              animate={{ opacity: [0.65, 1, 0.65] }}
              transition={{ duration: s.lampPulseSec, repeat: Infinity, ease: 'easeInOut' }}
            />
          ))}
        </div>
      )}

      {/* Sparks (soundbarrier / beating the leader) */}
      <div className="pointer-events-none absolute inset-0 z-25">
        <AnimatePresence>
          {sparks.map((s) => (
            <motion.div
              key={s.id}
              className="absolute"
              style={{ left: s.x, top: s.y }}
              initial={{ opacity: 0, scale: 0.6, x: 0, y: 0 }}
              animate={{ opacity: 1, scale: [1, 1.25, 0.7], x: s.dx, y: s.dy }}
              exit={{ opacity: 0 }}
              transition={{ duration: s.durationMs / 1000, ease: 'easeOut' }}
            >
              <div
                style={{
                  width: s.width,
                  height: s.height,
                  borderRadius: 999,
                  background: `linear-gradient(90deg, hsla(${s.hue}, 100%, 70%, 0.95), rgba(255,255,255,0.9), transparent)`,
                  boxShadow: `0 0 18px hsla(${s.hue}, 100%, 70%, 0.75)`,
                  transform: `rotate(${s.rotate}deg)`,
                }}
              />
            </motion.div>
          ))}
        </AnimatePresence>
      </div>

      {/* Bubbles (idle) + emoji floaties (reactions) */}
      <div className="pointer-events-none absolute inset-0 z-30 overflow-hidden">
        <AnimatePresence>
          {floaties.map((b) => (
            <motion.div
              key={b.id}
              className="absolute bottom-6"
              style={{ left: `${b.leftPct}%`, opacity: b.opacity }}
              initial={{ opacity: 0, y: 0, scale: 0.9 }}
              animate={{
                opacity: b.opacity,
                y: -b.rise,
                scale: 1,
                x: b.kind === 'bubble' ? b.drift ?? 0 : 0,
              }}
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

            <motion.div
              ref={currentBarHostRef}
              className="relative h-12 overflow-hidden rounded-full bg-white/10"
              animate={
                isBreakthrough
                  ? { x: [0, -8, 8, -6, 6, -4, 4, 0] }
                  : { x: 0 }
              }
              transition={
                isBreakthrough
                  ? { duration: 0.6, ease: 'easeInOut' }
                  : { duration: 0.2 }
              }
            >
              <motion.div
                className={`absolute inset-y-0 left-0 rounded-full bg-gradient-to-r ${
                  isBeatingLeader
                    ? 'from-amber-300 via-rose-400 to-fuchsia-400'
                    : state.isPlaying && currentScore > leaderScore
                      ? 'from-fuchsia-400 via-rose-400 to-amber-300'
                      : 'from-fuchsia-500 to-indigo-400'
                }`}
                animate={{
                  width: `${effectiveCurrentBar}%`,
                  scaleY: isBeatingLeader ? [1, 1.28, 1] : 1,
                }}
                transition={{
                  width: { type: 'spring', stiffness: 280, damping: 22 },
                  scaleY: isBeatingLeader
                    ? { duration: 0.75, repeat: Infinity, ease: 'easeInOut' }
                    : { duration: 0.2 },
                }}
                style={{
                  filter: isBeatingLeader
                    ? 'drop-shadow(0 0 18px rgba(255,110,70,0.7)) drop-shadow(0 0 34px rgba(255,220,120,0.35))'
                    : undefined,
                }}
              >
                {/* Fire + energy layer (only while beating leader) */}
                {isBeatingLeader && (
                  <>
                    <motion.div
                      className="absolute inset-0"
                      style={{
                        backgroundImage:
                          'radial-gradient(circle at 20% 50%, rgba(255,255,255,0.55), transparent 55%), radial-gradient(circle at 65% 30%, rgba(255,240,150,0.55), transparent 60%), linear-gradient(90deg, rgba(255,80,40,0.0) 0%, rgba(255,80,40,0.65) 45%, rgba(255,200,90,0.55) 70%, rgba(255,255,255,0.15) 100%)',
                        mixBlendMode: 'screen',
                        opacity: 0.85,
                      }}
                      animate={{ x: ['-20%', '120%'] }}
                      transition={{ duration: 1.1, repeat: Infinity, ease: 'linear' }}
                    />
                    <motion.div
                      className="absolute inset-0"
                      style={{
                        backgroundImage:
                          'linear-gradient(120deg, transparent 0%, rgba(255,255,255,0.65) 50%, transparent 100%)',
                        mixBlendMode: 'screen',
                        opacity: 0.7,
                      }}
                      animate={{ x: ['-70%', '140%'] }}
                      transition={{ duration: 0.85, repeat: Infinity, ease: 'linear' }}
                    />
                  </>
                )}
              </motion.div>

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
            </motion.div>
          </div>
        </div>
      </div>
    </div>
  )
}
