import { useMemo, useSyncExternalStore } from 'react'
import type { KaraokeAction, KaraokeState, WireAction } from './types'
import { loadState, reduce, saveState } from './reducer'
import { uuid } from './util'

const tabId = uuid()
const seen = new Set<string>()

let state: KaraokeState = typeof window === 'undefined' ? ({} as KaraokeState) : loadState()

const listeners = new Set<() => void>()
const channel = typeof window !== 'undefined' ? new BroadcastChannel('karaoke.actions.v1') : null

function emit() {
  for (const fn of listeners) fn()
}

function applyAction(wire: WireAction) {
  if (seen.has(wire.actionId)) return
  seen.add(wire.actionId)

  state = reduce(state, wire.action)
  saveState(state)
  emit()
}

if (channel) {
  channel.onmessage = (ev) => {
    const wire = ev.data as WireAction
    if (!wire || typeof wire.actionId !== 'string') return
    if (wire.senderId === tabId) return
    applyAction(wire)
  }
}

export function dispatch(action: KaraokeAction) {
  const wire: WireAction = {
    actionId: uuid(),
    senderId: tabId,
    action,
  }

  applyAction(wire)
  channel?.postMessage(wire)
}

export function getState(): KaraokeState {
  return state
}

export function subscribe(fn: () => void) {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

export function useKaraokeState(): KaraokeState {
  return useSyncExternalStore(subscribe, getState)
}

export function useKaraokeActions() {
  return useMemo(() => ({ dispatch }), [])
}
