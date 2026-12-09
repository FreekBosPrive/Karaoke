import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, Navigate, NavLink, Outlet, useLocation, useNavigate, useOutletContext } from 'react-router-dom'
import { BattleInvitation } from '../components/BattleInvitation'
import { GuestCharacter } from '../components/GuestCharacter'
import { getGuest, guests } from '../state/guests'
import { activeBattleSinger, battleQueueRows } from '../state/battle'
import { BattleQueueLabel, battleQueueSurface } from '../components/BattleQueueLabel'
import { useScheduleTime } from '../app/useScheduleTime'
import { KaraokeCountdown } from '../ui/KaraokeCountdown'
import { Shell } from '../ui/Shell'
import { getGuestEventId, resetGuestRegistration, useDeviceIdentity, type DeviceIdentity } from '../app/useDeviceIdentity'
import { useGuestPartyStatus, type PartyStatus } from '../app/useGuestPartyStatus'
import { getState, sendArtistHeartbeat, stopArtistHeartbeat, useKaraokeActions, useKaraokeState, useKaraokeStateReady } from '../state/store'
import { getNowPlaying, getQueueSong } from '../state/reducer'
import { QUEUE_COOLDOWN_MS, REACTIONS } from '../state/types'
import { ReadyNotice } from '../ui/ReadyNotice'
import { SongCatalog } from '../catalog/SongCatalog'
import { readBurst, tapBurst, type ReactionBurst } from '../state/reactionBurst'
import type { KaraokeState, ReactionEmoji } from '../state/types'
import { ReactionBurstMeter } from '../ui/ReactionBurstMeter'
import { GuestPartySongs } from './GuestPartySongs'
import { ChristmasArtistSnow } from '../ui/ChristmasSnow'
import { ChristmasStellarator } from '../ui/ChristmasStellarator'
import { ChristmasWelcomeLights } from '../ui/ChristmasWelcomeLights'

const sections = [
  { path: '/', label: 'React' },
  { path: '/songs', label: 'Songs' },
  { path: '/queue', label: 'Queue' },
  { path: '/leaderboard', label: 'Scores' },
]

function deviceBurst(state: KaraokeState, deviceId: string) {
  return state.reactionBurst ?? (state.reactionBursts && Object.hasOwn(state.reactionBursts, deviceId) ? state.reactionBursts[deviceId] : undefined)
}

function useBurstLevel(buffer: ReactionBurst | undefined) {
  const [now, setNow] = useState(Date.now)
  const level = readBurst(buffer, now)
  const draining = level.charge > 0
  useEffect(() => {
    if (!draining) return
    const timer = window.setInterval(() => setNow(Date.now()), 75)
    return () => window.clearInterval(timer)
  }, [draining])
  return level
}

type ArtistContext = {
  deviceId: string
  displayName: string
  burst: ReactionBurst | undefined
  react: (emoji: ReactionEmoji, entryId: string) => void
  enqueue: (songId: string) => Promise<void>
  queueLocks: ReadonlySet<string>
  queueError: boolean
  queueClosed: boolean
}

export function ArtistPage() {
  const { eventId } = useKaraokeState()
  const stateReady = useKaraokeStateReady()
  const [guestEventId, setGuestEventId] = useState(getGuestEventId)
  const navigate = useNavigate()

  useEffect(() => {
    if (!stateReady || !eventId || eventId === guestEventId) return
    stopArtistHeartbeat()
    resetGuestRegistration(eventId)
    void navigate('/', { replace: true })
    setGuestEventId(eventId)
  }, [eventId, guestEventId, navigate, stateReady])

  if (!stateReady || (eventId && eventId !== guestEventId)) {
    return <Shell title="Karaoke" showNav={false}><p role="status">Connecting to the party…</p></Shell>
  }
  return <ArtistSession key={guestEventId} />
}

function ArtistSession() {
  const [stellaratorCharge, setStellaratorCharge] = useState(0)
  useEffect(() => {
    document.title = 'Karaoke'
  }, [])

  const { identity, register, finishWelcome } = useDeviceIdentity()
  const { pathname } = useLocation()
  const state = useKaraokeState()
  const { dispatch } = useKaraokeActions()
  const partyStatus = useGuestPartyStatus()
  const schedule = partyStatus?.schedule
  const now = useScheduleTime(schedule)
  const scheduledStart = Boolean(schedule && now >= schedule.startsAt)
  const queueClosed = Boolean(schedule && now >= schedule.endsAt)
  const mode = state.isPlaying || (partyStatus?.mode === 'pre-party' && scheduledStart) ? 'karaoke' : partyStatus?.mode ?? 'karaoke'
  const karaoke = mode === 'karaoke'
  const preParty = mode === 'pre-party'
  const christmas = state.themeId === 'gauss-fusion-christmas'
  const partySongs = preParty && (pathname === '/' || pathname === '/party-songs')
  const registered = Boolean(identity.displayName.trim() && identity.fighter)

  const [nameDraft, setNameDraft] = useState(identity.displayName)
  const [fighterDraft, setFighterDraft] = useState<'male' | 'female' | null>(identity.fighter)
  const [guestDraft, setGuestDraft] = useState('')
  const selectedGuest = getGuest(guestDraft)
  const customGuest = guestDraft === 'not-listed'
  const [editingName, setEditingName] = useState(false)
  const [queueLocks, setQueueLocks] = useState<ReadonlySet<string>>(new Set())
  const queueLocksRef = useRef(new Set<string>())
  const queueTimers = useRef(new Map<string, number>())
  const [queueError, setQueueError] = useState(false)
  const [dismissedNotice, setDismissedNotice] = useState<string>()
  const pendingBurst = useRef<{ count: number; buffer?: ReactionBurst }>({ count: 0 })
  const [optimisticBurst, setOptimisticBurst] = useState<ReactionBurst>()

  const react = (emoji: ReactionEmoji, entryId: string) => {
    const current = getState()
    if (!current.isPlaying || current.nowPlayingEntryId !== entryId) return
    const pending = pendingBurst.current
    const next = tapBurst(pending.count ? pending.buffer : deviceBurst(current, identity.deviceId), Date.now())
    if (!next) return
    pending.count++
    pending.buffer = next
    setOptimisticBurst(next)
    void dispatch({ type: 'reaction.send', emoji, deviceId: identity.deviceId, entryId }).finally(() => {
      if (--pending.count === 0) {
        pending.buffer = undefined
        setOptimisticBurst(undefined)
      }
    })
  }

  useEffect(() => {
    const timers = queueTimers.current
    return () => timers.forEach((timer) => window.clearTimeout(timer))
  }, [])

  useEffect(() => { window.scrollTo(0, 0) }, [pathname])

  const readyEntry = state.queue.find((entry) => entry.status === 'queued' && entry.singerDeviceId === identity.deviceId && entry.readyToken && entry.readyToken !== dismissedNotice)
  const readyToken = readyEntry?.readyToken

  const enqueue = useCallback(async (songId: string) => {
    if (queueClosed || !identity.displayName.trim()) return
    if (queueLocksRef.current.has(songId)) return
    queueLocksRef.current.add(songId)
    setQueueLocks(new Set(queueLocksRef.current))
    setQueueError(false)

    const unlock = () => {
      queueLocksRef.current.delete(songId)
      queueTimers.current.delete(songId)
      setQueueLocks(new Set(queueLocksRef.current))
    }
    const added = await dispatch({ type: 'queue.enqueue', songId, singerName: identity.displayName, deviceId: identity.deviceId })
    if (added) queueTimers.current.set(songId, window.setTimeout(unlock, QUEUE_COOLDOWN_MS))
    else {
      unlock()
      setQueueError(true)
    }
  }, [dispatch, identity.deviceId, identity.displayName, queueClosed])

  async function dismissReady(entryId: string, readyToken: string) {
    setDismissedNotice(readyToken)
    if (!(await dispatch({ type: 'queue.dismissReady', entryId, readyToken, deviceId: identity.deviceId }))) {
      setDismissedNotice((current) => current === readyToken ? undefined : current)
    }
  }

  // Presence heartbeat (for the Host party people list)
  useEffect(() => {
    if (!registered) return
    const tick = () =>
      sendArtistHeartbeat({ deviceId: identity.deviceId, displayName: identity.displayName })

    // immediate ping + then every 3s
    tick()
    const t = window.setInterval(tick, 3000)
    return () => {
      window.clearInterval(t)
      stopArtistHeartbeat()
    }
  }, [registered, identity.deviceId, identity.displayName])

  const themeClass = christmas ? 'gauss-artist' : undefined
  if (!registered || editingName) {
    return (
      <Shell title="Karaoke" showNav={false} className={themeClass}>
        {christmas && <ChristmasStellarator charge={stellaratorCharge} />}
        {christmas && !editingName && <ChristmasWelcomeLights />}
        <form className="mx-auto mt-6 max-w-sm space-y-4 rounded-2xl border border-white/10 bg-white/5 p-5"
          onSubmit={event => {
            event.preventDefault()
            const name = selectedGuest?.name ?? (customGuest ? nameDraft.trim() : '')
            const fighter = selectedGuest?.fighter ?? fighterDraft
            if (!name) return
            if (!fighter) return
            void dispatch({ type: 'battle.setFighter', deviceId: identity.deviceId, fighter, guestId: selectedGuest?.id })
            register(name, fighter, selectedGuest?.id ?? null, !editingName)
            setEditingName(false)
          }}>
          <h1 className="text-2xl font-semibold">{editingName ? 'Change your name' : 'Welcome to Karaoke!'}</h1>
          <label className="block text-sm font-medium">Your name
            <select required className="mt-1 block min-h-11 w-full rounded-xl border border-white/15 bg-slate-900 px-3 py-2 text-base"
              value={guestDraft} onChange={event => setGuestDraft(event.currentTarget.value)}>
              <option value="" disabled>Choose your name</option>
              {guests.map(guest => <option key={guest.id} value={guest.id}>{guest.name}</option>)}
              <option value="not-listed">Not listed</option>
            </select>
          </label>
          {selectedGuest && <GuestCharacter guestId={selectedGuest.id} fighter={selectedGuest.fighter} className="mx-auto w-32" />}
          {customGuest && <>
          <label className="block text-sm font-medium">Enter your name
            <input className="mt-1 block min-h-11 w-full rounded-xl border border-white/15 bg-black/30 px-3 py-2 text-base"
              autoComplete="nickname" enterKeyHint="go" required maxLength={80} value={nameDraft}
              onChange={event => setNameDraft(event.currentTarget.value)} />
          </label>
          <fieldset className="space-y-2">
            <legend className="text-sm font-medium">Choose your battle fighter</legend>
            <div className="grid grid-cols-2 gap-3">
              {(['male', 'female'] as const).map(fighter => (
                <button key={fighter} type="button" aria-pressed={fighterDraft === fighter}
                  className={`min-h-11 rounded-xl border px-3 py-2 font-semibold ${fighterDraft === fighter ? 'border-amber-300 bg-amber-300 text-black' : 'border-white/20'}`}
                  onClick={() => setFighterDraft(fighter)}>{fighter === 'male' ? 'Male fighter' : 'Female fighter'}</button>
              ))}
            </div>
          </fieldset>
          {fighterDraft && <GuestCharacter fighter={fighterDraft} className="mx-auto w-32" />}
          </>}
          <button type="submit" disabled={!selectedGuest && !(customGuest && nameDraft.trim() && fighterDraft)}
            className="min-h-11 w-full rounded-xl bg-[var(--accent-a)] px-4 font-semibold text-black disabled:opacity-40">
            {editingName ? 'Save name' : 'Join Party'}
          </button>
          {editingName && <button type="button" className="min-h-11 w-full text-sm underline" onClick={() => setEditingName(false)}>Cancel</button>}
        </form>
      </Shell>
    )
  }

  if (identity.welcomePending) {
    return (
      <Shell title="Karaoke" showNav={false} className={themeClass}>
        {christmas && <ChristmasStellarator charge={stellaratorCharge} />}
        <section aria-labelledby="guest-welcome-title" className="mx-auto max-w-sm space-y-4 text-center">
          <div className="relative">
            <GuestCharacter guestId={identity.guestId} fighter={identity.fighter!} className="w-full" />
            <div className="absolute inset-x-0 bottom-0 rounded-b-2xl bg-slate-950/90 p-4 text-white">
              <h1 id="guest-welcome-title" className="text-xl font-bold">Welcome, {identity.displayName}!</h1>
              <p className="mt-1 text-sm">Pick songs for the party, queue a karaoke performance, and cheer for the singers.</p>
            </div>
          </div>
          <button type="button" onClick={finishWelcome} className="min-h-11 w-full rounded-xl bg-[var(--accent-a)] px-4 font-semibold text-black">Continue</button>
        </section>
      </Shell>
    )
  }

  return (
    <Shell title={`Karaoke • ${preParty ? 'Pre-party' : karaoke ? 'Artists' : 'After-party'}`} showNav={false}
      className={themeClass} headerAction={
        <button type="button" className="-my-2 ml-2 min-h-11 shrink-0 text-sm text-white/75 underline"
          onClick={() => {
            setGuestDraft(getGuest(identity.guestId)?.id ?? 'not-listed')
            setNameDraft(identity.guestId ? '' : identity.displayName)
            setFighterDraft(identity.guestId ? null : identity.fighter)
            setEditingName(true)
          }}>Change name</button>
      }>
      {christmas && <ChristmasArtistSnow />}
      {christmas && <ChristmasStellarator charge={stellaratorCharge} />}
      {preParty && <nav aria-label="Song requests" className="mb-3 grid grid-cols-2 gap-2 text-sm font-semibold">
        <Link to="/party-songs" aria-current={partySongs ? 'page' : undefined}
          className={`grid min-h-11 place-items-center rounded-xl border ${partySongs ? 'border-transparent bg-emerald-300 text-black' : 'border-white/15'}`}>Pre-party music</Link>
        <Link to="/songs" aria-current={!partySongs ? 'page' : undefined}
          className={`grid min-h-11 place-items-center rounded-xl border ${!partySongs ? 'border-transparent bg-[var(--accent-a)] text-black' : 'border-white/15'}`}>Karaoke sign-up</Link>
      </nav>}
      {karaoke && <nav aria-label="Karaoke sections" className="sticky top-[53px] z-[9] -mx-4 -mt-6 mb-4 grid grid-cols-4 gap-1.5 border-b border-white/10 bg-black/75 px-4 py-2 text-sm font-medium backdrop-blur sm:gap-2">
        {sections.map(({ path, label }) => (
          <NavLink key={path} to={path} end className={({ isActive }) => `flex min-h-11 items-center justify-center rounded-xl border ${isActive ? 'border-transparent bg-[var(--accent-a)] font-semibold text-black' : 'border-white/15'}`}>
            {label}
          </NavLink>
        ))}
      </nav>}
      {(state.battles ?? []).filter(b => b.status === 'inviting' && b.singers.some(s => s.deviceId === identity.deviceId && !b.decisions[identity.deviceId])).map(b =>
        <BattleInvitation key={b.id} battle={b} deviceId={identity.deviceId}
          onRespond={choice => void dispatch({ type: 'battle.respond', battleId: b.id, deviceId: identity.deviceId, choice })} />
      )}
      {mode !== 'after-party' && <KaraokeCountdown schedule={schedule} now={now} playing={state.isPlaying} />}
      {preParty && !partySongs && <nav aria-label="Karaoke sign-up sections" className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
        <NavLink to="/songs" className={({ isActive }) => isActive ? 'font-semibold underline' : 'text-white/70'}>Find a song</NavLink>
        <NavLink to="/queue" className={({ isActive }) => `inline-flex flex-wrap items-center gap-1.5 ${isActive ? 'font-semibold' : 'text-white/70'}`}>
          <span className={pathname === '/queue' ? 'underline' : undefined}>Karaoke queue</span>
          {state.queue.some(entry => entry.status === 'queued') && <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-300 motion-safe:animate-[challenge-arrow_1.2s_ease-in-out_infinite]">
            <span aria-hidden="true">←</span> Challenge someone
          </span>}
        </NavLink>
      </nav>}
      {karaoke && readyEntry && readyToken && (
        <ReadyNotice
          key={readyToken}
          christmas={christmas}
          songTitle={getQueueSong(state, readyEntry)?.title}
          onDismiss={() => void dismissReady(readyEntry.id, readyToken)}
        />
      )}
      {partySongs ? (
        partyStatus?.open ? <GuestPartySongs identity={identity} preParty queuedVideoIds={partyStatus.queuedVideoIds} queuedSongs={partyStatus.queuedSongs} nowPlayingVideoId={partyStatus.nowPlayingVideoId ?? null}
          onQueued={christmas ? () => setStellaratorCharge(charge => charge + 1) : undefined} /> : <p role="status">Pre-party requests are closed.</p>
      ) : karaoke && pathname === '/party-songs' ? (
        <Navigate to="/songs" replace />
      ) : karaoke || preParty ? (
        <Outlet context={{ deviceId: identity.deviceId, displayName: identity.displayName, queueClosed, enqueue, queueLocks, queueError, react, burst: optimisticBurst ?? deviceBurst(state, identity.deviceId) } satisfies ArtistContext} />
      ) : (
        <ArtistAfterParty identity={identity} status={partyStatus} />
      )}
    </Shell>
  )
}

function ArtistAfterParty({ identity, status }: { identity: DeviceIdentity; status: PartyStatus | null }) {
  const [section, setSection] = useState<'Queue' | 'Leaderboard'>('Queue')
  return <div className="space-y-3">
    <nav aria-label="After-party sections" className="sticky top-[53px] z-[9] -mx-4 grid grid-cols-2 gap-2 border-b border-white/10 bg-black/75 px-4 py-2 text-sm font-medium backdrop-blur">
      {(['Queue', 'Leaderboard'] as const).map(label => <button key={label} type="button" aria-pressed={section === label}
        className={`min-h-11 rounded-xl border ${section === label ? 'border-transparent bg-[var(--accent-a)] font-semibold text-black' : 'border-white/15'}`}
        onClick={() => { setSection(label); window.scrollTo(0, 0) }}>{label}</button>)}
    </nav>
    {section === 'Queue' ? (
      status?.open ? <GuestPartySongs identity={identity} queuedVideoIds={status.queuedVideoIds} queuedSongs={status.queuedSongs} nowPlayingVideoId={status.nowPlayingVideoId ?? null} />
        : <p role="status">Waiting for the host to open song requests.</p>
    ) : <>
      <h1 className="text-xl font-semibold">Tonight’s karaoke scores</h1>
      <ArtistLeaderboard />
    </>}
  </div>
}

export function ArtistNowPlaying() {
  const { burst, react } = useOutletContext<ArtistContext>()
  const state = useKaraokeState()
  const nowPlaying = getNowPlaying(state)
  const playingEntryId = state.isPlaying ? state.nowPlayingEntryId : null
  const battle = state.battles?.find(item => item.status === 'performing' && item.singers.some(singer => singer.entryId === playingEntryId))
  const level = useBurstLevel(burst)
  const canReact = Boolean(playingEntryId) && !level.locked
  return (
    <section id="reactions" className="min-w-0 break-words rounded-2xl border border-white/10 bg-white/5 p-3 sm:p-5">
      <div className="text-xs uppercase tracking-widest text-white/50">Now Playing</div>
      {nowPlaying.song ? (
        <div className="mt-2">
          <div className="text-lg font-semibold">
            {nowPlaying.song.artist} — {nowPlaying.song.title}
          </div>
          <div className="mt-1 text-sm text-white/60">Singer: {battle ? activeBattleSinger(battle) === 'both' ? battle.singers.map(singer => singer.name).join(' & ') : battle.singers[activeBattleSinger(battle) as 0 | 1].name : nowPlaying.entry?.singerName}</div>
        </div>
      ) : (
        <div className="mt-2 text-white/60">Nothing playing right now.</div>
      )}
      <div className="mt-4">
        <div className="text-xs uppercase tracking-widest text-white/50">React (scoring)</div>
        <div className="mt-2 grid grid-cols-7 gap-1 sm:gap-2" role="group" aria-label="Reactions">
          {REACTIONS.map((r) => (
            <button
              key={r.key}
              type="button"
              aria-label={r.label}
              className={`grid min-h-12 min-w-0 place-items-center rounded-xl border p-0 text-[clamp(1.5rem,7vw,1.875rem)] leading-none transition ${
                canReact
                  ? 'border-white/10 bg-black/30 hover:bg-black/40'
                  : 'cursor-not-allowed border-white/5 bg-black/10 opacity-40'
              }`}
              disabled={!canReact}
              onClick={() => {
                if (!playingEntryId) return
                react(r.key, playingEntryId)
              }}
            >
              <span aria-hidden="true">{r.emoji}</span>
            </button>
          ))}
        </div>
        <ReactionBurstMeter level={level} themeId={state.themeId} />
        {!playingEntryId && <div className="mt-2 text-xs text-white/50">Reactions unlock only while playing.</div>}
      </div>
    </section>
  )
}

export function ArtistSongs() {
  const { deviceId, enqueue, queueLocks, queueError, queueClosed } = useOutletContext<ArtistContext>()
  const state = useKaraokeState()
  const mine = state.queue.filter(entry => entry.status === 'queued' && entry.singerDeviceId === deviceId)
  return <>
    {mine.length > 0 && <section aria-label="My karaoke songs" className="mb-3 rounded-xl border border-white/15 px-3 py-2 text-sm">
      <h2 className="font-semibold">My karaoke songs</h2>
      <ul className="text-white/75">{mine.map(entry => <li key={entry.id}>{getQueueSong(state, entry)?.title ?? 'Song'} <span className="text-emerald-200">· Queued</span></li>)}</ul>
    </section>}
    {queueClosed && <p className="mb-3 text-sm text-white/75">Karaoke sign-up closed</p>}
    <SongCatalog songs={state.catalog} themeId={state.themeId} onQueue={enqueue} queueLabel="Sign up to sing" queueDisabled={queueClosed}
      queued={queueLocks} queueError={queueError ? 'Couldn’t sign up. Please try again.' : undefined} />
  </>
}

export function ArtistQueue() {
  const { deviceId, displayName } = useOutletContext<ArtistContext>()
  const state = useKaraokeState()
  const { dispatch } = useKaraokeActions()
  const [removing, setRemoving] = useState<string>()
  const [challenging, setChallenging] = useState<string>()
  const [error, setError] = useState(false)
  const queue = battleQueueRows(state.queue, state.battles)

  async function remove(entryId: string) {
    if (removing) return
    setRemoving(entryId)
    setError(false)
    const removed = await dispatch({ type: 'queue.removeOwn', entryId, deviceId })
    setError(!removed)
    setRemoving(undefined)
  }

  return (
    <section className="min-w-0 rounded-2xl border border-white/10 bg-white/5 p-3 sm:p-5">
      <h2 className="text-xs uppercase tracking-widest text-white/65">Queue</h2>
      {error && <p role="alert" className="mt-2 text-sm text-rose-300">Couldn’t remove the song. It may have already started or been removed.</p>}
      {queue.length ? (
        <ol className="mt-3 space-y-2">
          {queue.map(({ entry, partner, battle }) => {
            const song = getQueueSong(state, entry)
            const isPlaying = entry.status === 'playing'
            const ownEntry = !isPlaying && [entry, partner].find(item => item?.singerDeviceId === deviceId)
            const reserved = (state.battles ?? []).some(b => b.status !== 'declined' && b.singers.some(s => s.entryId === entry.id))
            const canChallenge = entry.status === 'queued' && entry.singerDeviceId !== deviceId && !reserved && Boolean(displayName.trim())
            return (
              <li key={entry.id} className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 ${battle ? battleQueueSurface : isPlaying ? 'border-fuchsia-400/60 bg-fuchsia-500/10' : 'border-white/10 bg-black/30'}`}>
                {battle ? <BattleQueueLabel battle={battle} song={song ? `${song.artist} — ${song.title}` : 'Unknown song'} playing={isPlaying} /> : <div className="min-w-0 break-words">
                  <div className="text-sm font-semibold">{entry.singerName}{isPlaying ? ' — NOW' : ''}</div>
                  <div className="text-xs text-white/70">{song ? `${song.artist} — ${song.title}` : 'Unknown song'}</div>
                </div>}
                {canChallenge && (
                  <button type="button" className="min-h-11 shrink-0 rounded-lg border border-amber-300/60 px-3 text-sm font-bold text-amber-200 disabled:opacity-50"
                    disabled={Boolean(challenging)}
                    onClick={async () => {
                      setChallenging(entry.id)
                      setError(false)
                      const ok = await dispatch({ type: 'battle.challenge', entryId: entry.id, deviceId, singerName: displayName })
                      if (!ok) setError(true)
                      setChallenging(undefined)
                    }}>Challenge</button>
                )}
                {ownEntry && (
                  <button type="button" className="min-h-11 shrink-0 rounded-lg border border-rose-300/40 px-2.5 text-sm font-semibold text-rose-200 disabled:opacity-50" aria-label={battle ? 'Withdraw from battle' : `Remove ${song?.title ?? 'song'} from the queue`} disabled={Boolean(removing)} onClick={() => void remove(ownEntry.id)}>
                    {removing === ownEntry.id ? 'Removing…' : battle ? 'Withdraw' : 'Remove'}
                  </button>
                )}
              </li>
            )
          })}
        </ol>
      ) : <p className="mt-3 text-white/65">Queue is empty.</p>}
    </section>
  )
}

export function ArtistLeaderboard() {
  const { leaderboard, history } = useKaraokeState()
  const artist = useOutletContext<ArtistContext | undefined>()
  const ownIds = new Set(history.filter(entry => artist && entry.singerDeviceId === artist.deviceId).map(entry => entry.id))
  const ownRank = leaderboard.findIndex(entry => ownIds.has(entry.id))
  return (
    <section className="min-w-0 rounded-2xl border border-white/10 bg-white/5 p-3 sm:p-5">
      <h2 className="text-xs uppercase tracking-widest text-white/65">Leaderboard</h2>
      {ownRank >= 0 && <p className="mt-2 text-sm font-semibold text-amber-200">
        Your best · #{ownRank + 1}{ownRank > 0 && ` · ${leaderboard[0].score - leaderboard[ownRank].score} points behind first`}
      </p>}
      {leaderboard.length ? (
        <ol className="mt-3 space-y-2">
          {leaderboard.map((entry, index) => (
            <li key={entry.id} className="flex items-center justify-between gap-3 rounded-xl bg-black/30 px-3 py-2">
              <div className="min-w-0 break-words">
                <div className="font-semibold">#{index + 1} — {entry.singerName}</div>
                <div className="text-xs text-white/70">{entry.songTitle}</div>
              </div>
              <div className="shrink-0 text-lg font-extrabold">{entry.score}</div>
            </li>
          ))}
        </ol>
      ) : <p className="mt-3 text-white/65">No scores yet.</p>}
    </section>
  )
}
