import { useEffect, useState } from 'react'
import { getStageBridge, type StageIdleEvent, type StagePlaybackEvent } from './stageBridge'
import type { KaraokeSchedule } from './useScheduleTime'
import { sendPlaybackProgress } from '../state/store'

export type PartyState = {
  mode: 'karaoke' | 'pre-party' | 'after-party'
  schedule?: KaraokeSchedule | null
  enabledModes: { 'pre-party': boolean; 'after-party': boolean }
  nowPlayingId: string | null
  playbackId: string | null
  playlistId: string | null
  autoQueuedFor?: string
  crossfadeFromId?: string | null
  queue: { id: string; videoId: string }[]
  afterPartyId?: string
  overlayInterval?: number
  overlay?: { kind: 'leaderboard' | 'fullscreen' | 'hide'; id: string } | null
  encore?: { playbackId: string; youtubeId: string; singerName: string; songTitle: string } | null
}

type PartyResponse = { state: PartyState; revision: number }

export function useStagePartyMusic(viewerId: string, karaokePlaying: boolean) {
  const [snapshot, setSnapshot] = useState<PartyResponse | null>(null)
  const [visible, setVisible] = useState<{ playbackId: string; handoffId?: string } | null>(null)
  const party = snapshot?.state ?? null
  const mode = party?.mode
  const active = party !== null && !karaokePlaying && (mode === 'pre-party' || mode === 'after-party') && party.enabledModes?.[mode] === true
  const encore = active ? party.encore ?? null : null
  const playbackId = active ? encore?.playbackId ?? party.playbackId : null
  const queueId = active && !encore ? party.nowPlayingId ?? undefined : undefined
  const youtubeId = active ? encore?.youtubeId ?? party.queue.find(entry => entry.id === queueId)?.videoId : undefined
  const next = queueId ? party?.queue.find(entry => entry.id !== queueId) : undefined
  const fade = active && !playbackId

  useEffect(() => {
    const lifetime = new AbortController()
    let timer: number | undefined
    const refresh = async () => {
      let delay = 5000
      try {
        const signal = AbortSignal.any([lifetime.signal, AbortSignal.timeout(3500)])
        const response = await fetch('/api/party-music', { cache: 'no-store', signal })
        if (!response.ok) throw new Error('Party state unavailable')
        const next = await response.json() as PartyResponse
        if (next.state.mode !== 'karaoke') delay = 1500
        if (!lifetime.signal.aborted) setSnapshot(current => !current || next.revision >= current.revision ? next : current)
      } catch {
        delay = 2000
      } finally {
        if (!lifetime.signal.aborted) timer = window.setTimeout(refresh, delay)
      }
    }
    void refresh()
    return () => { lifetime.abort(); window.clearTimeout(timer) }
  }, [])

  useEffect(() => {
    const bridge = getStageBridge()
    if (!bridge) return
    if (!playbackId || !youtubeId) {
      bridge.postMessage({ type: 'party.stop', fade })
      return
    }
    const lifetime = new AbortController()
    let finished = false
    let retry: number | undefined
    const advance = async () => {
      try {
        const signal = AbortSignal.any([lifetime.signal, AbortSignal.timeout(4500)])
        const response = await fetch('/api/party-music', {
          method: 'POST', headers: { 'content-type': 'application/json' }, signal,
          body: JSON.stringify({ type: 'playback.advance', viewerId, playbackId }),
        })
        if (response.ok) {
          const next = await response.json() as PartyResponse
          if (!lifetime.signal.aborted) setSnapshot(current => !current || next.revision >= current.revision ? next : current)
          return
        }
        if (response.status === 403) return
      } catch { if (lifetime.signal.aborted) return }
      if (!lifetime.signal.aborted) retry = window.setTimeout(advance, 2000)
    }
    const onMessage = ({ data }: MessageEvent<StagePlaybackEvent | StageIdleEvent>) => {
      if (!data || !('entryId' in data) || data.entryId !== playbackId) return
      if (data.type === 'party.progress' && !finished) sendPlaybackProgress(data, viewerId, 'party.progress')
      if (data.type === 'party.ready') setVisible({ playbackId })
      if ((data.type === 'party.ended' || data.type === 'party.error') && !finished) {
        finished = true
        setVisible(data.handoffId ? { playbackId, handoffId: data.handoffId } : null)
        void advance()
      }
    }
    bridge.addEventListener('message', onMessage)
    bridge.postMessage({ type: 'party.play', entryId: playbackId, youtubeId, queueId })
    return () => {
      lifetime.abort()
      window.clearTimeout(retry)
      bridge.removeEventListener('message', onMessage)
    }
  }, [fade, playbackId, queueId, viewerId, youtubeId])

  const nextQueueId = next?.id
  const nextYoutubeId = next?.videoId
  const shouldAutoFill = Boolean(queueId && youtubeId && party?.playlistId && !nextQueueId && party.autoQueuedFor !== playbackId)
  useEffect(() => {
    if (!shouldAutoFill || !playbackId) return
    const bridge = getStageBridge()
    if (!bridge) return
    const lifetime = new AbortController()
    let pending = false
    let completed = false
    let retryAt = 0
    const autoFill = async (remainingSeconds: number) => {
      pending = true
      try {
        const signal = AbortSignal.any([lifetime.signal, AbortSignal.timeout(4500)])
        const response = await fetch('/api/party-music', {
          method: 'POST', headers: { 'content-type': 'application/json' }, signal,
          body: JSON.stringify({ type: 'queue.autoFill', viewerId, playbackId, remainingSeconds }),
        })
        if (response.ok) {
          const next = await response.json() as PartyResponse
          if (!lifetime.signal.aborted) setSnapshot(current => !current || next.revision >= current.revision ? next : current)
          completed = true
        } else if (response.status < 500) completed = true
      } catch {
        // The next playback sample can retry a temporary network failure.
      } finally {
        pending = false
        retryAt = Date.now() + 2000
      }
    }
    const onMessage = ({ data }: MessageEvent<StagePlaybackEvent | StageIdleEvent>) => {
      if (data?.type !== 'party.progress' || data.entryId !== playbackId || pending || completed || Date.now() < retryAt) return
      const remaining = data.duration - data.position
      if (Number.isFinite(remaining) && remaining > 0 && remaining <= 30) void autoFill(remaining)
    }
    bridge.addEventListener('message', onMessage)
    return () => { lifetime.abort(); bridge.removeEventListener('message', onMessage) }
  }, [playbackId, shouldAutoFill, viewerId])

  const canCue = !party?.crossfadeFromId || visible?.playbackId === playbackId
  useEffect(() => {
    if (canCue && playbackId && youtubeId) getStageBridge()?.postMessage({ type: 'party.cue', entryId: playbackId, queueId: nextQueueId, youtubeId: nextYoutubeId })
  }, [canCue, playbackId, youtubeId, nextQueueId, nextYoutubeId])

  useEffect(() => {
    if (!visible?.handoffId) return
    const timer = window.setTimeout(() => setVisible(current => current === visible ? null : current), 10000)
    return () => window.clearTimeout(timer)
  }, [visible])

  useEffect(() => {
    const bridge = getStageBridge()
    return () => bridge?.postMessage({ type: 'party.stop' })
  }, [])

  const showingVideo = Boolean(playbackId && visible && (visible.handoffId
    ? visible.handoffId === queueId || (visible.playbackId === playbackId && visible.handoffId === nextQueueId)
    : visible.playbackId === playbackId || (Boolean(queueId) && visible.playbackId === party?.crossfadeFromId)))
  return { active, party, encore, showingVideo }
}
