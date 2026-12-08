import type { PartyState } from './useStagePartyMusic'

export function canShowStageBattle(karaokePlaying: boolean, resultVisible: boolean, showingPartyVideo: boolean, mode?: PartyState['mode']) {
  return !karaokePlaying && !resultVisible && (!showingPartyVideo || mode === 'pre-party')
}
