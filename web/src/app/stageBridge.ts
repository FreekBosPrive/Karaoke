import type { AudioLevels, PlaybackProgress } from '../state/types'

export type StagePlaybackEvent = {
  type: 'ready' | 'ended' | 'error' | 'party.ready' | 'party.ended' | 'party.error'
  entryId: string
  message?: string
  handoffId?: string | null
} | ({ type: 'progress' } & PlaybackProgress) | ({ type: 'party.progress' } & PlaybackProgress)

export type StageIdleEvent = { type: 'idleTrack'; label: string | null } | { type: 'idleReset' }

type StageSound = 'boom' | 'applause'

type StageBridge = {
  postMessage(message: { type: 'play'; entryId: string; youtubeId: string; reportTiming: true } | { type: 'party.play'; entryId: string; youtubeId: string; queueId?: string } | { type: 'party.cue'; entryId: string; youtubeId?: string; queueId?: string } | { type: 'stop' } | { type: 'party.stop'; fade?: boolean } | { type: 'sound'; cue: StageSound; playing: boolean } | { type: 'audio'; levels: AudioLevels } | { type: 'idle'; enabled: boolean; stageIdle: boolean }): void
  addEventListener(type: 'message', handler: (event: MessageEvent<StagePlaybackEvent | StageIdleEvent>) => void): void
  removeEventListener(type: 'message', handler: (event: MessageEvent<StagePlaybackEvent | StageIdleEvent>) => void): void
}

declare global {
  interface Window {
    karaokeStage?: boolean
  }
}

export function getStageBridge() {
  return window.karaokeStage === true
    ? (window as Window & { chrome?: { webview?: StageBridge } }).chrome?.webview
    : undefined
}

export function setStageSound(cue: StageSound, playing: boolean) {
  getStageBridge()?.postMessage({ type: 'sound', cue, playing })
}
