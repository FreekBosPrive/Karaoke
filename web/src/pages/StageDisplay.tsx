import { BattleQueuePositionOverlay, BattleStageOverlay } from '../components/BattleStageOverlay'
import { BattleSingers } from '../components/BattleSingers'
import { useStageBattlePresentation } from '../app/useStageBattlePresentation'
import { canShowStageBattle } from '../app/stageBattleVisibility'
import { useScheduleTime } from '../app/useScheduleTime'
import { KaraokeCountdown } from '../ui/KaraokeCountdown'
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { getStageBridge, setStageSound, type StageIdleEvent, type StagePlaybackEvent } from '../app/stageBridge'
import { useStagePartyMusic } from '../app/useStagePartyMusic'
import { getNowPlaying, getQueueSong } from '../state/reducer'
import { battleQueuePositions, type Battle } from '../state/battle'
import { claimViewer, releaseViewer, sendPlaybackProgress, useKaraokeActions, useKaraokeState, useKaraokeStateReady } from '../state/store'
import { uuid } from '../state/util'
import { REACTIONS, type LeaderboardEntry } from '../state/types'
import { getTheme } from '../theme/getTheme'
import { SingerScoreBar } from '../ui/SingerScoreBar'
import { battleRevealMs, StageBattleBars } from '../ui/StageBattleBars'
import { StageLeaderboard, StageStandings, type StageResult } from '../ui/StageLeaderboard'
import { AfterPartyStage, EncoreEffects } from '../ui/AfterPartyStage'
import { PartyVideoBorder, PrePartyPresentation } from '../ui/PrePartyPresentation'
import { AudienceEncouragement } from '../ui/AudienceEncouragement'

const ChristmasStageIdle = lazy(() => import('../ui/ChristmasStageIdle'))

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

const setLeadSound = (playing: boolean) => setStageSound('boom', playing)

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

export function StageDisplay() {
  if (!getStageBridge()) return <div className="p-6">Open the Karaoke Windows app to display the stage.</div>
  return <ConnectedStage />
}

function ConnectedStage() {
  const [viewerId] = useState(uuid)
  const [viewerStatus, setViewerStatus] = useState<'waiting' | 'active' | 'occupied' | 'offline'>('waiting')
  useEffect(() => {
    document.title = 'Karaoke Stage'
    document.documentElement.classList.add('desktop-stage')
    let cancelled = false
    let renewing = false
    let leaseTimeout: number | undefined
    const renew = async () => {
      if (renewing) return
      renewing = true
      const next = await claimViewer(viewerId)
      renewing = false
      if (cancelled) {
        if (next === 'active') releaseViewer(viewerId)
        return
      }
      if (next !== 'offline') window.clearTimeout(leaseTimeout)
      if (next === 'active') leaseTimeout = window.setTimeout(() => setViewerStatus('offline'), 25_000)
      setViewerStatus((current) => next === 'offline' && current === 'active' ? current : next)
    }
    const release = () => releaseViewer(viewerId)
    const initial = window.setTimeout(renew, 0)
    const interval = window.setInterval(renew, 8_000)
    window.addEventListener('pagehide', release)
    window.addEventListener('pageshow', renew)
    return () => {
      cancelled = true
      document.documentElement.classList.remove('desktop-stage')
      window.clearTimeout(initial)
      window.clearTimeout(leaseTimeout)
      window.clearInterval(interval)
      window.removeEventListener('pagehide', release)
      window.removeEventListener('pageshow', renew)
      release()
    }
  }, [viewerId])

  if (viewerStatus !== 'active') {
    return (
      <div role="status" className="grid min-h-screen place-items-center bg-black p-6 text-center text-lg">
        {viewerStatus === 'occupied' ? 'There is already a stage display running.' : viewerStatus === 'offline' ? 'Couldn’t connect the stage display. Retrying…' : 'Connecting stage display…'}
      </div>
    )
  }

  return <VideoStage viewerId={viewerId} />
}

function VideoStage({ viewerId }: { viewerId: string }) {
  const state = useKaraokeState()
  const stateReady = useKaraokeStateReady()
  const reducedMotion = useReducedMotion()
  const { dispatch } = useKaraokeActions()
  const nowPlaying = useMemo(() => getNowPlaying(state), [state])
  const performingBattle = state.battles?.find(b => b.status === 'performing' && b.singers.some(s => s.entryId === state.nowPlayingEntryId))

  const previousBattleStatuses = useRef<Map<string, Battle['status']> | null>(null)
  useEffect(() => {
    if (!stateReady) return
    const battles = state.battles ?? []
    const previous = previousBattleStatuses.current
    previousBattleStatuses.current = new Map(battles.map(battle => [battle.id, battle.status]))
    if (!previous) return
    if (battles.some(battle => battle.status === 'inviting' && !previous.has(battle.id))) setStageSound('boom', true)
    if (battles.some(battle => battle.status === 'confirmed' && previous.get(battle.id) === 'inviting')) setStageSound('applause', true)
  }, [state.battles, stateReady])


  const theme = useMemo(() => getTheme(state.themeId), [state.themeId])
  const christmas = theme.id === 'gauss-fusion-christmas'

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
    if (state.isPlaying || christmas) return
    const t = window.setInterval(() => setSpotlights(makeSpotlights()), 6500)
    return () => window.clearInterval(t)
  }, [state.isPlaying, christmas])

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
    if (state.isPlaying || christmas) return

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
  }, [state.isPlaying, christmas])


  const youtubeId = nowPlaying.song?.youtubeId
  const playingEntryId = nowPlaying.entry?.id

  const entryId = state.isPlaying && youtubeId ? playingEntryId : undefined
  const { leaderboard, lastPerformance } = state
  const [scoreReveal, setScoreReveal] = useState<{
    playingId: string | undefined; playingBattleId: string | undefined; finishedId: string | undefined
    before: LeaderboardEntry[]; result: (StageResult & { battle?: Battle }) | null
  }>(() => ({ playingId: entryId, playingBattleId: performingBattle?.id, finishedId: lastPerformance?.id, before: leaderboard, result: null }))
  if (scoreReveal.playingId !== entryId || scoreReveal.finishedId !== lastPerformance?.id) {
    const sameSong = entryId && scoreReveal.playingId === entryId
    setScoreReveal({
      playingId: entryId,
      playingBattleId: performingBattle?.id,
      finishedId: lastPerformance?.id,
      before: sameSong ? scoreReveal.before : leaderboard,
      result: !state.isPlaying && lastPerformance && lastPerformance.id === scoreReveal.playingId
        ? { performance: lastPerformance, before: scoreReveal.before, after: leaderboard,
          battle: state.battles?.find(battle => battle.id === scoreReveal.playingBattleId && battle.status === 'finished') } : null,
    })
  }
  const showResult = !state.isPlaying && scoreReveal.result?.performance.id === lastPerformance?.id && scoreReveal.result
  const resultId = showResult ? showResult.performance.id : undefined
  const revealDelay = showResult && showResult.battle && !reducedMotion ? battleRevealMs : 0
  const [readyResultId, setReadyResultId] = useState<string>()
  const [expiredResultId, setExpiredResultId] = useState<string>()
  useEffect(() => {
    if (!resultId) return
    const ready = revealDelay ? window.setTimeout(() => setReadyResultId(resultId), revealDelay) : undefined
    const timer = window.setTimeout(() => setExpiredResultId(resultId), 10_000 + revealDelay)
    return () => { window.clearTimeout(ready); window.clearTimeout(timer) }
  }, [resultId, revealDelay])
  const resultVisible = Boolean(resultId && resultId !== expiredResultId)
  const resultReady = revealDelay === 0 || readyResultId === resultId
  const battleBars = performingBattle ?? (showResult && !resultReady ? showResult.battle : undefined)
  const portraitBattle = performingBattle ?? (showResult ? showResult.battle : undefined)
  const bridge = getStageBridge()!
  const { youtube, boom, applause, idle, previewSeconds, fadeSeconds, idleMusicEnabled } = state.audioLevels
  const [idleLabel, setIdleLabel] = useState<string | null>(null)
  useEffect(() => {
    bridge.postMessage({ type: 'audio', levels: { youtube, boom, applause, idle, previewSeconds, fadeSeconds, idleMusicEnabled } })
  }, [bridge, youtube, boom, applause, idle, previewSeconds, fadeSeconds, idleMusicEnabled])
  const partyMusic = useStagePartyMusic(viewerId, state.isPlaying)
  const canShowBattle = canShowStageBattle(state.isPlaying, resultVisible, partyMusic.showingVideo, partyMusic.party?.mode)
  const { battle: stageBattle, phase: battlePhase } = useStageBattlePresentation(state.battles, stateReady, canShowBattle)
  const battleSong = stageBattle && getQueueSong(state,
    state.queue.find(item => item.song && stageBattle.singers.some(singer => singer.entryId === item.id)) ?? stageBattle)
  const showingBattleInvite = canShowBattle && Boolean(stageBattle)
  const schedule = partyMusic.party?.schedule
  const scheduleNow = useScheduleTime(schedule)
  const finalMinutes = Boolean(schedule && scheduleNow >= schedule.startsAt && scheduleNow < schedule.endsAt &&
    schedule.endsAt - scheduleNow <= 15 * 60_000 && !state.isPlaying && leaderboard.length)
  const karaokeFinished = Boolean(partyMusic.party?.mode === 'karaoke' && schedule && scheduleNow >= schedule.endsAt && !state.isPlaying)
  const afterPartyId = partyMusic.active ? partyMusic.party?.afterPartyId : undefined
  const stageIdle = !state.isPlaying && !partyMusic.active
  const idleEnabled = stageIdle && idleMusicEnabled && idle > 0
  useEffect(() => {
    if (!stageIdle) return
    const onMessage = ({ data }: MessageEvent<StagePlaybackEvent | StageIdleEvent>) => {
      if (data?.type === 'idleTrack') setIdleLabel(data.label)
      if (data?.type === 'idleReset') {
        setIdleLabel(null)
        setFloaties([])
        setIdlePulsePct(2)
        setSpotlights(makeSpotlights())
      }
    }
    const enable = () => bridge.postMessage({ type: 'idle', enabled: idleEnabled, stageIdle: true })
    const disable = () => bridge.postMessage({ type: 'idle', enabled: false, stageIdle: false })
    bridge.addEventListener('message', onMessage)
    window.addEventListener('pagehide', disable)
    window.addEventListener('pageshow', enable)
    enable()
    return () => {
      disable()
      bridge.removeEventListener('message', onMessage)
      window.removeEventListener('pagehide', disable)
      window.removeEventListener('pageshow', enable)
      setIdleLabel(null)
    }
  }, [bridge, idleEnabled, stageIdle])
  const [event, setEvent] = useState<Exclude<StagePlaybackEvent, { type: 'progress' | 'party.progress' }>>()
  const [songTiming, setSongTiming] = useState<{ entryId: string; position: number; duration: number }>()
  const playback = entryId && event?.entryId === entryId ? event : undefined

  useEffect(() => {
    if (!entryId || !youtubeId) return
    const onMessage = ({ data }: MessageEvent<StagePlaybackEvent | StageIdleEvent>) => {
      if (!data || !('entryId' in data) || data.type === 'party.progress' || data.entryId !== entryId) return
      if (data.type === 'progress') {
        setSongTiming(data)
        sendPlaybackProgress(data, viewerId)
      }
      else setEvent(data)
    }
    bridge.addEventListener('message', onMessage)
    bridge.postMessage({ type: 'play', entryId, youtubeId, reportTiming: true })
    return () => {
      bridge.removeEventListener('message', onMessage)
      bridge.postMessage({ type: 'stop' })
    }
  }, [bridge, entryId, viewerId, youtubeId])

  const upcoming = state.queue.find(item => item.status === 'queued')
  const upcomingBattle = upcoming && state.battles?.find(b => b.status === 'confirmed' && b.singers.some(s => s.entryId === upcoming.id))
  const upcomingName = upcomingBattle ? upcomingBattle.singers.map(s => s.name).join(' + ') : upcoming?.singerName
  const showUpcoming = Boolean(entryId && songTiming?.entryId === entryId && Number.isFinite(songTiming.duration) && songTiming.duration > 0 && songTiming.position > 0 && songTiming.duration - songTiming.position <= 20 && songTiming.duration - songTiming.position > 0 && upcomingName)

  const ended = playback?.type === 'ended'
  const welcomeVisible = playback?.type !== 'ready' && !partyMusic.showingVideo
  useEffect(() => {
    if (!entryId || !ended) return
    let cancelled = false
    let retry: number | undefined
    const finish = async () => {
      const accepted = await dispatch({ type: 'playback.ended', entryId, viewerId })
      if (!cancelled && !accepted) retry = window.setTimeout(finish, 2000)
    }
    void finish()
    return () => {
      cancelled = true
      window.clearTimeout(retry)
    }
  }, [dispatch, ended, entryId, viewerId])

  return (
    <div className={`stage-screen relative min-h-screen overflow-hidden${christmas ? ' gauss-stage' : ''}`}>
      {partyMusic.party?.mode !== 'after-party' && <KaraokeCountdown schedule={schedule} now={scheduleNow} playing={state.isPlaying} stage />}
      <div className="pointer-events-none absolute inset-x-0 bottom-8 z-[65] flex justify-center">
        <AnimatePresence>
          {showUpcoming && !partyMusic.active && (
            <motion.div key={`${entryId}-upcoming`} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}
              className="max-w-[60%] rounded-xl bg-black/75 px-6 py-3 text-center text-white shadow-lg"
              aria-label="Up next singer">
              <div className="text-xs font-semibold uppercase tracking-widest text-white/70">Up next</div>
              <div className="truncate text-xl font-bold">{upcomingName}</div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
      {entryId && playback?.type === 'ready' && !partyMusic.active && !showUpcoming && !state.leaderboardVisible &&
        <AudienceEncouragement key={entryId} lastReactionId={state.recentReactions.at(-1)?.id} />}
      {playback?.type === 'error' && (
        <div role="status" className="stage-playback-error absolute bottom-8 left-4 z-50 text-center text-lg text-white">
          {playback.message} Ask the host to stop the song and start another one.
        </div>
      )}
      {/* Welcome image overlay (idle). Fades out before video shows. */}
      <motion.div
        className={`pointer-events-none absolute inset-0 z-10 ${christmas ? 'gauss-stage-welcome' : 'bg-black'}`}
        aria-hidden={!welcomeVisible}
        animate={{ opacity: welcomeVisible ? 1 : 0 }}
        transition={{ duration: 0.9, ease: 'easeInOut' }}
      >
        {christmas ? <Suspense fallback={null}>
          <ChristmasStageIdle animate={!state.isPlaying && welcomeVisible} showLeader={showLeader} karaoke={partyMusic.party?.mode === 'karaoke'} />
        </Suspense> : <div
          className={`absolute inset-x-4 bottom-6 bg-contain bg-center bg-no-repeat sm:inset-x-8 ${showLeader ? 'top-36' : 'top-24'}`}
          style={{ backgroundImage: `url(${theme.welcomeImageUrl ?? '/images/karaoke-party-welcome.png'})` }}
        />}
      </motion.div>

      {/* Spotlights (idle only) */}
      {!christmas && !state.isPlaying && !partyMusic.showingVideo && (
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
      <div className="pointer-events-none absolute inset-0 z-30 overflow-hidden" hidden={partyMusic.showingVideo}>
        <AnimatePresence>
          {floaties.filter(floaty => !christmas || floaty.kind === 'emoji').map((b) => (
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

      <div className="pointer-events-none absolute inset-x-0 top-8 bottom-4 z-40 flex flex-col gap-6">
        <div className="relative z-10 mx-auto w-full max-w-[clamp(32rem,44vw,60rem)] shrink-0 px-4" role="group" aria-label="Stage score bars" hidden={partyMusic.active || showingBattleInvite}>
          {battleBars ? <StageBattleBars key={battleBars.id} battle={battleBars}
            record={performingBattle ? leader?.score : showResult ? showResult.before[0]?.score : undefined}
            scoreStyle={theme.singerScoreStyle ?? 'neon'} /> : <div className="space-y-3">
            {showLeader && (
              <div className="relative z-0 h-10 overflow-hidden rounded-full bg-white/10">
                <motion.div
                  className={`absolute inset-y-0 left-0 rounded-full bg-gradient-to-r ${christmas ? 'from-[#1c2158] via-[#285918] to-[#4c9429]' : 'from-sky-400 to-emerald-400'}`}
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
              name={idleEnabled && idleLabel ? idleLabel : currentSingerName}
              fillPct={state.isPlaying ? currentBar : idlePulsePct}
              leaderFillPct={showLeader ? leaderBar : null}
              playingEntryId={state.isPlaying ? playingEntryId ?? null : null}
              isAhead={isBeatingLeader}
              onLeadSound={setLeadSound}
            />
          </div>}
        </div>
        <div className="stage-ranking-slot relative min-h-0 flex-1">
          {!partyMusic.active && showResult && (
            <AnimatePresence>
              {resultVisible && resultReady && <StageLeaderboard key={resultId} result={showResult} battleId={showResult.battle?.id} scoreStyle={theme.singerScoreStyle ?? 'neon'} />}
            </AnimatePresence>
          )}
          {!partyMusic.active && (state.leaderboardVisible || finalMinutes || karaokeFinished) && !resultVisible && (
            <StageStandings entries={finalMinutes ? leaderboard.slice(0, 3) : leaderboard} showGap={finalMinutes} scoreStyle={theme.singerScoreStyle ?? 'neon'} />
          )}
        </div>
      </div>
      {portraitBattle && <BattleSingers key={portraitBattle.id} battle={portraitBattle} resultVisible={resultVisible} />}
      {canShowBattle && <AnimatePresence mode="wait">
        {showingBattleInvite && stageBattle && <motion.div key={`${stageBattle.id}-${battlePhase === 'position' ? 'position' : 'battle'}`}
          className="pointer-events-none absolute inset-0 z-[65]" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
          transition={{ duration: reducedMotion ? 0 : .6 }}>
          {battlePhase === 'position' ? <BattleQueuePositionOverlay battle={stageBattle}
            positions={battleQueuePositions(stageBattle, state.queue, state.battles)} christmas={christmas} /> :
            <BattleStageOverlay battle={stageBattle} song={battleSong} christmas={christmas} />}
        </motion.div>}
      </AnimatePresence>}
      {afterPartyId && <AfterPartyStage key={afterPartyId} session={afterPartyId} viewerId={viewerId}
        interval={partyMusic.party?.overlayInterval ?? 120} command={partyMusic.party?.overlay} paused={!!partyMusic.encore} />}
      {partyMusic.encore && partyMusic.showingVideo && <EncoreEffects key={partyMusic.encore.playbackId} singerName={partyMusic.encore.singerName} />}
      {partyMusic.active && partyMusic.party?.mode === 'pre-party' && partyMusic.showingVideo &&
        <PrePartyPresentation christmas={christmas} welcomeImageUrl={theme.welcomeImageUrl} />}
      {partyMusic.active && (partyMusic.party?.mode === 'after-party' || (partyMusic.showingVideo && !partyMusic.encore)) &&
        <PartyVideoBorder christmas={christmas} preParty={partyMusic.party?.mode === 'pre-party'} />}
      <figure className="stage-join-qr pointer-events-none absolute z-50">
        <img src="/images/karaoke-join-qr.svg" alt="Scan to open the karaoke artist page" width={192} height={192} />
        <figcaption>{partyMusic.party?.mode === 'pre-party' && !partyMusic.showingVideo ? 'Karaoke sign-up open' : 'karaoke.freekbos.de'}</figcaption>
      </figure>
    </div>
  )
}
