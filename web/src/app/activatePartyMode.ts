import type { Mode, useHostParty } from './useHostParty'

export async function activatePartyMode(mode: Mode, send: ReturnType<typeof useHostParty>['send']) {
  const state = await send({ type: 'mode.set', mode })
  if (mode !== 'karaoke' && state?.mode === mode && !state.playbackId && !state.encore && !state.spotifyTakeover) {
    await send({ type: 'playback.startNext' })
  }
}
