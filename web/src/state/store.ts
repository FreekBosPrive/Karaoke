import { useMemo, useSyncExternalStore } from 'react'
import { getDeviceId } from '../app/useDeviceIdentity'
import { getStageBridge } from '../app/stageBridge'
import { startSiteMutation } from '../app/siteRelease'
import type { KaraokeAction, KaraokeState, PlaybackProgress, Song } from './types'
import { sendPresenceHeartbeat, type PresenceHeartbeatPayload } from '../app/presence'
import { createDefaultState, loadState, reduce, saveState, STORAGE_KEY } from './reducer'

const useServer = import.meta.env.PROD
const endpoint = '/api/party'
const defaults = createDefaultState()
let state = useServer ? defaults : loadState()
let catalog: Song[] = []
let catalogRequest: Promise<void> | undefined
let revision = -1
let reading = false
const listeners = new Set<() => void>()
const presenceListeners = new Set<() => void>()
const progressListeners = new Set<() => void>()
let progress: PlaybackProgress | undefined
let partyProgress: PlaybackProgress | undefined
type PartySnapshot = { revision: number; serverTime?: number; state: Omit<KaraokeState, 'catalog'> }
type Person = { deviceId: string; displayName: string }
type RealtimeStatus = 'connecting' | 'live' | 'offline' | 'legacy'
type ProgressMessageType = 'progress' | 'party.progress'
type LiveMessage = ({ type: 'state' } & PartySnapshot) | ({ type: ProgressMessageType } & PlaybackProgress) | { type: 'presence'; people: Person[] } | { type: 'pong' }
let realtime = { status: (useServer ? 'connecting' : 'legacy') as RealtimeStatus, people: [] as Person[] }
let socket: WebSocket | undefined
let connecting = false
let retryTimer: number | undefined
let probeTimer: number | undefined
let attempts = 0
let heartbeat: PresenceHeartbeatPayload | undefined

const getRealtime = () => realtime
function subscribePresence(listener: () => void) {
  presenceListeners.add(listener)
  return () => presenceListeners.delete(listener)
}

function updateRealtime(status: RealtimeStatus, people: Person[] = []) {
  if (realtime.status === status && !realtime.people.length && !people.length) return
  realtime = { status, people }
  for (const listener of presenceListeners) listener()
}

export function useRealtimePresence() {
  return useSyncExternalStore(subscribePresence, getRealtime)
}

function setPlaybackProgress(next?: PlaybackProgress, type: ProgressMessageType = 'progress') {
  if ((type === 'party.progress' ? partyProgress : progress) === next) return
  if (type === 'party.progress') partyProgress = next
  else progress = next
  for (const listener of progressListeners) listener()
}

function subscribePlaybackProgress(listener: () => void) {
  progressListeners.add(listener)
  return () => progressListeners.delete(listener)
}

export function usePlaybackProgress(type: ProgressMessageType = 'progress') {
  return useSyncExternalStore(subscribePlaybackProgress, () => type === 'party.progress' ? partyProgress : progress)
}

export function sendPlaybackProgress({ entryId, position, duration }: PlaybackProgress, viewerId: string, type: ProgressMessageType = 'progress') {
  if (realtime.status === 'live' && socket?.readyState === WebSocket.OPEN) {
    socket.send(JSON.stringify({ type, entryId, position, duration, viewerId }))
  }
}

export function sendArtistHeartbeat(payload: PresenceHeartbeatPayload) {
  heartbeat = payload
  if (realtime.status === 'legacy') {
    sendPresenceHeartbeat(payload)
  } else if (realtime.status === 'live' && socket?.readyState === WebSocket.OPEN) {
    socket.send(JSON.stringify({ type: 'heartbeat', displayName: payload.displayName }))
  }
}

export function stopArtistHeartbeat() {
  heartbeat = undefined
}

function emit() {
  for (const listener of listeners) listener()
}

function receive(snapshot: PartySnapshot) {
  if (snapshot.revision <= revision) return
  revision = snapshot.revision
  state = { ...defaults, ...snapshot.state, audioLevels: { ...defaults.audioLevels, ...snapshot.state.audioLevels }, catalog }
  if (!state.isPlaying || progress?.entryId !== state.nowPlayingEntryId) setPlaybackProgress()
  if (state.reactionBurst && typeof snapshot.serverTime === 'number') {
    state.reactionBurst = { ...state.reactionBurst, updatedAt: state.reactionBurst.updatedAt - snapshot.serverTime + Date.now() }
  }
  emit()
}

export function loadCatalog(force = false): Promise<void> {
  if (catalog.length && !force) return Promise.resolve()
  if (catalogRequest) return catalogRequest
  const controller = new AbortController()
  const timeout = window.setTimeout(() => controller.abort(), 10_000)
  catalogRequest = fetch('/api/catalog', { signal: controller.signal, cache: 'no-store' }).then(async response => {
    if (!response.ok) throw new Error('Catalog unavailable')
    const { songs } = await response.json() as { songs: Song[] }
    if (!Array.isArray(songs)) throw new Error('Invalid catalog')
    catalog = songs
    state = { ...state, catalog }
    emit()
  }).finally(() => {
    window.clearTimeout(timeout)
    catalogRequest = undefined
  })
  return catalogRequest
}

let lastCatalogVersion: string | undefined
async function refreshCatalogVersion() {
  if (document.hidden) return
  try {
    const response = await fetch('/api/catalog?view=versions', { cache: 'no-store', signal: AbortSignal.timeout(5000) })
    if (!response.ok) return
    const { karaoke } = await response.json() as { karaoke: string }
    if (lastCatalogVersion !== undefined && karaoke !== lastCatalogVersion) await loadCatalog(true)
    lastCatalogVersion = karaoke
  } catch { /* Retry at the next interval. */ }
}
if (useServer) {
  void refreshCatalogVersion()
  window.setInterval(() => void refreshCatalogVersion(), 8000)
  document.addEventListener('visibilitychange', () => { if (!document.hidden) void refreshCatalogVersion() })
}

async function refresh() {
  if (reading || document.visibilityState === 'hidden') return
  reading = true
  const controller = new AbortController()
  const timeout = window.setTimeout(() => controller.abort(), 5_000)
  try {
    const res = await fetch(endpoint, {
      headers: { 'x-karaoke-device': getDeviceId(), 'x-karaoke-revision': String(revision) },
      signal: controller.signal,
    })
    if (res.status === 200) receive(await res.json())
  } catch {
    return
  } finally {
    window.clearTimeout(timeout)
    reading = false
  }
}

function retryRealtime() {
  updateRealtime('offline')
  window.clearTimeout(retryTimer)
  const delay = Math.min(8000, 400 * 2 ** Math.min(attempts++, 5)) + Math.random() * 250
  retryTimer = window.setTimeout(connectRealtime, delay)
}

function currentRole() {
  const path = location.pathname.replace(/\/$/, '')
  if (path === '/host' || path.startsWith('/host/')) return 'host'
  return path === '/stage-display' && getStageBridge() ? 'video' : 'artist'
}

async function connectRealtime() {
  if (connecting || socket || realtime.status === 'legacy') return
  const role = currentRole()
  if (role === 'artist' && document.hidden) return
  window.clearTimeout(retryTimer)
  connecting = true
  const controller = new AbortController()
  const timeout = window.setTimeout(() => controller.abort(), 5_000)
  try {
    const res = await fetch(`${endpoint}?realtime=1&role=${role}`, {
      headers: { 'x-karaoke-device': getDeviceId() },
      signal: controller.signal,
      redirect: 'error',
    })
    if (!res.ok) throw new Error('Realtime ticket unavailable')
    const config = await res.json() as { enabled: false } | { enabled: true; url: string; ticket: string }
    if (!config.enabled) {
      updateRealtime('legacy')
      if (heartbeat) sendArtistHeartbeat(heartbeat)
      void refresh()
      window.setInterval(refresh, 1250)
      return
    }
    if (role === 'artist' && document.hidden) return
    const client = new WebSocket(config.url)
    socket = client
    const handshake = window.setTimeout(() => client.close(), 25_000)
    client.addEventListener('open', () => client.send(JSON.stringify({ type: 'auth', ticket: config.ticket })))
    client.addEventListener('message', event => {
      if (socket !== client) return
      let message: LiveMessage
      try { message = JSON.parse(event.data) as LiveMessage } catch { return }
      if (message.type === 'state') {
        window.clearTimeout(handshake)
        attempts = 0
        if (realtime.status !== 'live') {
          updateRealtime('live')
          if (heartbeat) sendArtistHeartbeat(heartbeat)
        }
        receive(message)
      } else if (message.type === 'presence') {
        updateRealtime(realtime.status, message.people)
      } else if (message.type === 'progress') {
        if (state.isPlaying && state.nowPlayingEntryId === message.entryId) setPlaybackProgress(message)
      } else if (message.type === 'party.progress') {
        setPlaybackProgress(message, message.type)
      } else if (message.type === 'pong') {
        window.clearTimeout(probeTimer)
      }
    })
    client.addEventListener('error', () => client.close())
    client.addEventListener('close', () => {
      window.clearTimeout(handshake)
      if (socket !== client) return
      window.clearTimeout(probeTimer)
      socket = undefined
      setPlaybackProgress()
      setPlaybackProgress(undefined, 'party.progress')
      retryRealtime()
    })
  } catch {
    retryRealtime()
  } finally {
    window.clearTimeout(timeout)
    connecting = false
  }
}

function resumeRealtime() {
  if (document.hidden) return
  if (realtime.status === 'legacy') { void refresh(); return }
  const client = socket
  if (realtime.status !== 'live' || client?.readyState !== WebSocket.OPEN) {
    void connectRealtime()
    return
  }
  client.send(JSON.stringify({ type: 'probe' }))
  if (heartbeat) sendArtistHeartbeat(heartbeat)
  window.clearTimeout(probeTimer)
  probeTimer = window.setTimeout(() => client.close(), 2500)
}

if (useServer && (location.pathname.replace(/\/$/, '') !== '/stage-display' || getStageBridge())) {
  void refresh()
  void connectRealtime()
  window.addEventListener('online', resumeRealtime)
  window.addEventListener('pageshow', resumeRealtime)
  document.addEventListener('visibilitychange', resumeRealtime)
} else if (!useServer) {
  window.addEventListener('storage', (event) => {
    if (event.key !== STORAGE_KEY) return
    state = { ...loadState(), catalog }
    emit()
  })
}

export async function dispatch(action: KaraokeAction): Promise<boolean> {
  if (!useServer) {
    const previous = { ...loadState(), catalog }
    state = reduce(previous, action)
    saveState(state)
    emit()
    return !['reaction.send', 'playback.startEntry'].includes(action.type) || state !== previous
  }

  const done = startSiteMutation()
  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-karaoke-device': getDeviceId() },
      body: JSON.stringify(action),
      redirect: 'error',
      signal: action.type === 'reaction.send' || action.type === 'audio.setLevels' ? AbortSignal.timeout(10_000) : undefined,
    })
    if (res.ok || (action.type === 'reaction.send' && [409, 429].includes(res.status))) {
      const snapshot = await res.json()
      if (typeof snapshot.revision === 'number') receive(snapshot)
    }
    return res.ok
  } catch {
    return false
  } finally {
    done()
  }
}

export async function claimViewer(viewerId: string): Promise<'active' | 'occupied' | 'offline'> {
  if (!useServer) return 'active'
  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ type: 'video.claim', viewerId }),
      signal: AbortSignal.timeout(5000),
    })
    return res.ok ? 'active' : res.status === 409 ? 'occupied' : 'offline'
  } catch {
    return 'offline'
  }
}

export function releaseViewer(viewerId: string) {
  if (!useServer) return
  void fetch(endpoint, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ type: 'video.release', viewerId }),
    keepalive: true,
  }).catch(() => undefined)
}

export function getState(): KaraokeState {
  return state
}

export function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function useKaraokeState(): KaraokeState {
  return useSyncExternalStore(subscribe, getState)
}

export function useKaraokeStateReady() {
  return useSyncExternalStore(subscribe, () => !useServer || revision >= 0)
}

export function useKaraokeActions() {
  return useMemo(() => ({ dispatch }), [])
}
