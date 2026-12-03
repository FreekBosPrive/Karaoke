export type ReleaseStatus = { release?: string; refreshReady?: boolean }

const release = import.meta.env?.VITE_KARAOKE_RELEASE as string | undefined
const reloadKey = 'karaoke.releaseReload'
const retryDelay = 60_000
let pendingMutations = 0

export function withReleaseCheck(path: string) {
  return release ? `${path}${path.includes('?') ? '&' : '?'}release=${encodeURIComponent(release)}` : path
}

export function startSiteMutation() {
  pendingMutations++
  return () => { pendingMutations-- }
}

export function refreshForRelease(status: ReleaseStatus, karaokePlaying: boolean) {
  const next = status.release
  if (!release || typeof next !== 'string' || !/^[a-f0-9]{40}$/.test(next) || next === release || status.refreshReady !== true ||
      karaokePlaying || pendingMutations > 0 || document.hidden || !navigator.onLine) return

  const now = Date.now()
  try {
    const previous = JSON.parse(sessionStorage.getItem(reloadKey) ?? 'null') as { from: string; to: string; time: number } | null
    if (previous?.from === release && previous.to === next && now - previous.time < retryDelay) return
    sessionStorage.setItem(reloadKey, JSON.stringify({ from: release, to: next, time: now }))
  } catch { return }
  window.location.reload()
}
