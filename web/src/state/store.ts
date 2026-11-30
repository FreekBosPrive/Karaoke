import { useMemo, useSyncExternalStore } from 'react'
import { getDeviceId } from '../app/useDeviceIdentity'
import type { KaraokeAction, KaraokeState } from './types'
import { createDefaultState, loadState, reduce, saveState, STORAGE_KEY } from './reducer'

const useServer = import.meta.env.PROD
const endpoint = '/api/party'
const defaults = createDefaultState()
let state = useServer ? defaults : loadState()
let revision = -1
let reading = false
const listeners = new Set<() => void>()

function emit() {
  for (const listener of listeners) listener()
}

function receive(snapshot: { revision: number; state: Omit<KaraokeState, 'catalog'> }) {
  if (snapshot.revision <= revision) return
  revision = snapshot.revision
  state = { ...snapshot.state, catalog: defaults.catalog }
  emit()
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

if (useServer) {
  void refresh()
  window.setInterval(refresh, 1_250)
  document.addEventListener('visibilitychange', refresh)
} else {
  window.addEventListener('storage', (event) => {
    if (event.key !== STORAGE_KEY) return
    state = loadState()
    emit()
  })
}

export async function dispatch(action: KaraokeAction): Promise<boolean> {
  if (!useServer) {
    state = reduce(loadState(), action)
    saveState(state)
    emit()
    return true
  }

  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-karaoke-device': getDeviceId() },
      body: JSON.stringify(action),
      redirect: 'error',
    })
    if (!res.ok) return false
    receive(await res.json())
    return true
  } catch {
    return false
  }
}

export async function claimViewer(viewerId: string): Promise<'active' | 'occupied' | 'offline'> {
  if (!useServer) return 'active'
  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ type: 'video.claim', viewerId }),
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

export function useKaraokeActions() {
  return useMemo(() => ({ dispatch }), [])
}
