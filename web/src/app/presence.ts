export type PresenceHeartbeatPayload = {
  deviceId: string
  displayName: string
}

export function sendPresenceHeartbeat(payload: PresenceHeartbeatPayload) {
  const body = JSON.stringify(payload)

  try {
    if (typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
      const blob = new Blob([body], { type: 'application/json' })
      navigator.sendBeacon('/api/presence/heartbeat', blob)
      return
    }
  } catch {
    // ignore
  }

  // Fallback
  void fetch('/api/presence/heartbeat', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body,
    keepalive: true,
  }).catch(() => undefined)
}
