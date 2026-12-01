import type { PlaybackProgress } from '../state/types'

export type StagePlaybackEvent = {
  type: 'ready' | 'ended' | 'error'
  entryId: string
  message?: string
} | ({ type: 'progress' } & PlaybackProgress)

type StageBridge = {
  postMessage(message: { type: 'play'; entryId: string; youtubeId: string; reportTiming: true } | { type: 'stop' }): void
  addEventListener(type: 'message', handler: (event: MessageEvent<StagePlaybackEvent>) => void): void
  removeEventListener(type: 'message', handler: (event: MessageEvent<StagePlaybackEvent>) => void): void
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
