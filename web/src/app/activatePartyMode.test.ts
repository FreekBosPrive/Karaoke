import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import { activatePartyMode } from './activatePartyMode.ts'

test('switching either party mode starts its queue or Auto DJ', async () => {
  for (const mode of ['pre-party', 'after-party'] as const) {
    const actions: string[] = []
    await activatePartyMode(mode, async action => {
      actions.push(action.type)
      return { mode, playbackId: null, encore: null, spotifyTakeover: false } as never
    })
    assert.deepEqual(actions, ['mode.set', 'playback.startNext'])
  }
})

test('switching to karaoke or a rejected mode never starts party music', async () => {
  for (const [mode, state] of [['karaoke', { mode: 'karaoke' }], ['pre-party', { mode: 'karaoke' }], ['after-party', undefined]] as const) {
    const actions: string[] = []
    await activatePartyMode(mode, async action => { actions.push(action.type); return state as never })
    assert.deepEqual(actions, ['mode.set'])
  }
})

test('existing playback, encore, and Spotify takeover are not interrupted', async () => {
  for (const state of [
    { playbackId: 'playing', encore: null, spotifyTakeover: false },
    { playbackId: null, encore: { playbackId: 'encore' }, spotifyTakeover: false },
    { playbackId: null, encore: null, spotifyTakeover: true },
  ]) {
    const actions: string[] = []
    await activatePartyMode('after-party', async action => { actions.push(action.type); return { mode: 'after-party', ...state } as never })
    assert.deepEqual(actions, ['mode.set'])
  }
})
