import { useEffect, useState } from 'react'
import { getStageBridge, type StageIdleEvent, type StagePlaybackEvent } from './stageBridge'

type PartyState = {
  mode: 'karaoke' | 'pre-party' | 'after-party'
  enabledModes: { 'pre-party': boolean; 'after-party': boolean }
  nowPlayingId: string | null
  playbackId: string | null
  queue: { id: string; videoId: string }[]
}

export function useStagePartyMusic(viewerId: string, karaokePlaying: boolean) {
  const [party, setParty] = useState<PartyState | null>(null)
  const [readyId, setReadyId] = useState<string | null>(null)
  const mode = party?.mode
  const active = party !== null && !karaokePlaying && (mode === 'pre-party' || mode === 'after-party') && party.enabledModes?.[mode] === true
  const playbackId = active ? party.playbackId : null
  const youtubeId = active ? party.queue.find(entry => entry.id === party.nowPlayingId)?.videoId : undefined

  useEffect(() => {
    const lifetime = new AbortController()
    let timer: number | undefined
    const refresh = async () => {
      let delay = 5000
      try {
        const signal = AbortSignal.any([lifetime.signal, AbortSignal.timeout(3500)])
        const response = await fetch('/api/party-music', { cache: 'no-store', signal })
        if (!response.ok) throw new Error('Party state unavailable')
        const { state } = await response.json() as { state: PartyState }
        if (state.mode !== 'karaoke') delay = 2000
        if (!lifetime.signal.aborted) setParty(state)
      } catch {
        if (!lifetime.signal.aborted) setParty(null)
      } finally {
        if (!lifetime.signal.aborted) timer = window.setTimeout(refresh, delay)
      }
    }
    void refresh()
    return () => { lifetime.abort(); window.clearTimeout(timer) }
  }, [])

  useEffect(() => {
    const bridge = getStageBridge()
    if (!bridge || !playbackId || !youtubeId) return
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
        if (response.ok || response.status === 403) return
      } catch { if (lifetime.signal.aborted) return }
      if (!lifetime.signal.aborted) retry = window.setTimeout(advance, 2000)
    }
    const onMessage = ({ data }: MessageEvent<StagePlaybackEvent | StageIdleEvent>) => {
      if (!data || !('entryId' in data) || data.entryId !== playbackId) return
      if (data.type === 'party.ready') setReadyId(playbackId)
      if ((data.type === 'party.ended' || data.type === 'party.error') && !finished) {
        finished = true
        setReadyId(null)
        void advance()
      }
    }
    bridge.addEventListener('message', onMessage)
    bridge.postMessage({ type: 'party.play', entryId: playbackId, youtubeId })
    return () => {
      lifetime.abort()
      window.clearTimeout(retry)
      bridge.removeEventListener('message', onMessage)
      bridge.postMessage({ type: 'party.stop' })
      setReadyId(null)
    }
  }, [playbackId, viewerId, youtubeId])

  return { active, showingVideo: Boolean(playbackId && readyId === playbackId) }
}
