import { useEffect, useMemo, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { getNowPlaying } from '../state/reducer'
import { claimViewer, releaseViewer, useKaraokeActions, useKaraokeState } from '../state/store'
import { uuid } from '../state/util'
import { REACTIONS } from '../state/types'
import { getTheme } from '../theme/getTheme'
import { SingerScoreBar } from '../ui/SingerScoreBar'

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
  const [viewerId] = useState(uuid)
  const [viewerStatus, setViewerStatus] = useState<'waiting' | 'active' | 'occupied' | 'offline'>('waiting')
  useEffect(() => {
    document.title = 'Karaoke (video)'
    let cancelled = false
    let renewing = false
    const renew = async () => {
      if (renewing) return
      renewing = true
      const next = await claimViewer(viewerId)
      renewing = false
      if (!cancelled) setViewerStatus((current) => next === 'offline' && current === 'active' ? current : next)
      else if (next === 'active') releaseViewer(viewerId)
    }
    const release = () => releaseViewer(viewerId)
    const initial = window.setTimeout(renew, 0)
    const interval = window.setInterval(renew, 8_000)
    window.addEventListener('pagehide', release)
    window.addEventListener('pageshow', renew)
    return () => {
      cancelled = true
      window.clearTimeout(initial)
      window.clearInterval(interval)
      window.removeEventListener('pagehide', release)
      window.removeEventListener('pageshow', renew)
      release()
    }
  }, [viewerId])

  if (viewerStatus !== 'active') {
    return (
      <div role="status" className="grid min-h-screen place-items-center bg-black p-6 text-center text-lg">
        {viewerStatus === 'occupied' ? 'There is already a video page started.' : viewerStatus === 'offline' ? 'Couldn’t connect the video page. Retrying…' : 'Connecting video page…'}
      </div>
    )
  }

  return <VideoStage viewerId={viewerId} />
}

function VideoStage({ viewerId }: { viewerId: string }) {
  const state = useKaraokeState()
  const { dispatch } = useKaraokeActions()
  const nowPlaying = useMemo(() => getNowPlaying(state), [state])

  const theme = useMemo(() => getTheme(state.themeId), [state.themeId])

  const leader = state.leaderboard[0]
  const showLeader = Boolean(leader)
  const scoreFloor = leader && leader.score <= 0 ? leader.score - 1 : 0
  const leaderScore = (leader?.score ?? 0) - scoreFloor
  const currentScore = state.score - scoreFloor
  const scale = Math.max(showLeader ? leaderScore * 1.12 : 30, currentScore, 1)
  const leaderBar = clampPct((leaderScore / scale) * 100)
  const currentBar = clampPct((currentScore / scale) * 100)
  const isBeatingLeader = state.isPlaying && showLeader && currentScore > leaderScore

  const currentSingerName = nowPlaying.entry?.singerName ?? ''
  const leaderSingerName = leader?.singerName ?? ''
  const leaderSongTitle = leader?.songTitle ?? ''

  const leaderLabel = leaderSongTitle.trim() ? `${leaderSingerName} • ${leaderSongTitle}` : leaderSingerName

  const [floaties, setFloaties] = useState<Floaty[]>([])
  const [idlePulsePct, setIdlePulsePct] = useState(2)
  const shownReactions = useRef(new Set<string>())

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
    const pending = state.recentReactions.filter((event) => !shownReactions.current.has(event.id) && Date.now() - Date.parse(event.at) < 4_000)
    shownReactions.current = new Set(state.recentReactions.map((event) => event.id))
    if (!state.isPlaying || !pending.length) return

    const floaties: Floaty[] = pending.map((event) => ({
      id: event.id,
      kind: 'emoji',
      emoji: REACTIONS.find((reaction) => reaction.key === event.emoji)?.emoji,
      leftPct: 10 + Math.random() * 80,
      size: 30 + Math.random() * 26,
      opacity: 1,
      rise: 320,
      durationMs: 2400,
      createdAt: Date.now(),
    }))

    const ids = new Set(floaties.map((floaty) => floaty.id))
    window.setTimeout(() => setFloaties((current) => [...current, ...floaties].slice(-64)), 0)
    window.setTimeout(() => setFloaties((current) => current.filter((floaty) => !ids.has(floaty.id))), 2_600)
  }, [state.isPlaying, state.recentReactions])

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
        size: 18 + Math.random() * 30,
        opacity: 0.72 + Math.random() * 0.25,
        rise: 260,
        drift: -36 + Math.random() * 72,
        durationMs: 5200,
        createdAt: Date.now(),
      }

      setFloaties((cur) => [...cur.slice(-36), floaty])

      window.setTimeout(() => {
        setFloaties((cur) => cur.filter((b) => b.id !== floaty.id))
      }, floaty.durationMs + 400)
    }, 640)

    return () => window.clearInterval(t)
  }, [state.isPlaying])


  const youtubeId = nowPlaying.song?.youtubeId
  const playingEntryId = nowPlaying.entry?.id

  const playerHostRef = useRef<HTMLDivElement | null>(null)
  const playerRef = useRef<any>(null)
  const loadedEntryRef = useRef<{ id: string; muted: boolean } | null>(null)
  const soundEnabledRef = useRef(false)
  const [playerReady, setPlayerReady] = useState(false)
  const [playbackPrompt, setPlaybackPrompt] = useState<'sound' | 'play' | null>('sound')

  const enablePlayback = () => {
    const player = playerRef.current
    if (!player || !playerReady) return
    soundEnabledRef.current = true
    setPlaybackPrompt(null)
    player.unMute()
    const entry = loadedEntryRef.current
    if (entry) {
      entry.muted = false
      player.playVideo()
    }
  }

  // Initialize player once.
  useEffect(() => {
    let cancelled = false

    const init = async () => {
      if (!playerHostRef.current) return
      if (playerRef.current) return

      const YT = await loadYouTubeIFrameApi()
      if (cancelled) return

      const host = playerHostRef.current
      if (!host) return
      const iframe = document.createElement('iframe')
      const params = new URLSearchParams({
        controls: '0',
        rel: '0',
        playsinline: '1',
        enablejsapi: '1',
        origin: window.location.origin,
      })
      iframe.title = 'Karaoke video'
      iframe.className = 'h-full w-full border-0'
      iframe.allow = 'autoplay; encrypted-media'
      iframe.referrerPolicy = 'strict-origin-when-cross-origin'
      iframe.src = `https://www.youtube-nocookie.com/embed/?${params}`
      host.replaceChildren(iframe)
      playerRef.current = new YT.Player(iframe, {
        events: {
          onReady: () => {
            if (cancelled) return
            setPlayerReady(true)
          },
          onAutoplayBlocked: ({ target }: any) => {
            const entry = loadedEntryRef.current
            if (cancelled || !entry) return
            soundEnabledRef.current = false
            if (entry.muted) {
              setPlaybackPrompt('play')
              return
            }
            entry.muted = true
            setPlaybackPrompt('sound')
            target.mute()
            target.playVideo()
          },
          onError: () => {
            if (!cancelled && loadedEntryRef.current) setPlaybackPrompt(null)
          },
          onStateChange: (ev: any) => {
            const entry = loadedEntryRef.current
            if (cancelled || !entry) return
            if (ev.data === 1) setPlaybackPrompt(entry.muted ? 'sound' : null)
            if (ev.data === 0) {
              void dispatch({ type: 'playback.ended', entryId: entry.id, viewerId })
            }
          },
        },
      })
    }

    void init()

    return () => {
      cancelled = true
      loadedEntryRef.current = null
      playerRef.current?.destroy?.()
      playerRef.current = null
    }
  }, [dispatch, viewerId])

  // Keep player in sync with state.
  useEffect(() => {
    const player = playerRef.current
    if (!player || !playerReady) return

    try {
      if (!youtubeId || !playingEntryId || !state.isPlaying) {
        if (!loadedEntryRef.current) return
        loadedEntryRef.current = null
        player.stopVideo?.()
        setPlaybackPrompt(soundEnabledRef.current ? null : 'sound')
        return
      }

      if (loadedEntryRef.current?.id === playingEntryId) return
      const muted = !soundEnabledRef.current
      loadedEntryRef.current = { id: playingEntryId, muted }
      setPlaybackPrompt(muted ? 'sound' : null)
      if (muted) player.mute()
      else player.unMute()
      player.loadVideoById(youtubeId)
    } catch {
      // ignore
    }
  }, [state.isPlaying, youtubeId, playingEntryId, playerReady])

  return (
    <div className="relative min-h-screen overflow-hidden bg-black">
      {/* Video layer */}
      <div className="absolute inset-0 z-0">
        <div ref={playerHostRef} className="h-full w-full" />
      </div>

      {playerReady && playbackPrompt && (
        <button
          type="button"
          className="absolute bottom-4 right-4 z-50 rounded-full border border-white/40 bg-black px-4 py-2 text-sm font-semibold text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-white"
          onClick={enablePlayback}
        >
          {playbackPrompt === 'play' ? 'Start video with sound' : 'Enable sound'}
        </button>
      )}

      {/* Welcome image overlay (idle). Fades out before video shows. */}
      <motion.div
        className="pointer-events-none absolute inset-0 z-10 bg-black"
        animate={{ opacity: state.isPlaying ? 0 : 1 }}
        transition={{ duration: 0.9, ease: 'easeInOut' }}
      >
        <div
          className={`absolute inset-x-4 bottom-6 bg-contain bg-center bg-no-repeat sm:inset-x-8 ${showLeader ? 'top-36' : 'top-24'}`}
          style={{ backgroundImage: `url(${theme.welcomeImageUrl ?? '/images/karaoke-party-welcome.png'})` }}
        />
      </motion.div>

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
              exit={{ opacity: 0, transition: { duration: 0.35 } }}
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
        <div className="mx-auto w-full max-w-[clamp(32rem,44vw,60rem)] px-4">
          <div className="space-y-3">
            {showLeader && (
              <div className="relative z-0 h-10 overflow-hidden rounded-full bg-white/10">
                <motion.div
                  className="absolute inset-y-0 left-0 rounded-full bg-gradient-to-r from-sky-400 to-emerald-400"
                  animate={{ width: `${leaderBar}%` }}
                  transition={{ type: 'spring', stiffness: 220, damping: 30 }}
                />
                <div className="relative z-10 truncate px-5 text-lg font-extrabold leading-10 tracking-tight text-white drop-shadow">
                  {leaderLabel}
                </div>
              </div>
            )}

            <SingerScoreBar
              scoreStyle={theme.singerScoreStyle ?? 'neon'}
              name={currentSingerName}
              fillPct={state.isPlaying ? currentBar : idlePulsePct}
              leaderFillPct={showLeader ? leaderBar : null}
              playingEntryId={state.isPlaying ? playingEntryId ?? null : null}
              isAhead={isBeatingLeader}
            />
          </div>
        </div>
      </div>
    </div>
  )
}
