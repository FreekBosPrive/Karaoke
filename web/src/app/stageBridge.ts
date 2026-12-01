export type StagePlaybackEvent = {
  type: 'ready' | 'ended' | 'error'
  entryId: string
  message?: string
}

type StageBridge = {
  postMessage(message: { type: 'play'; entryId: string; youtubeId: string } | { type: 'stop' }): void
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
