'use strict'

const MODES = Object.freeze({
  PRE_PARTY: 'pre-party',
  KARAOKE: 'karaoke',
  AFTER_PARTY: 'after-party',
})

const VALID_MODES = Object.freeze(Object.values(MODES))

function isPartyMode(value) {
  return typeof value === 'string' && VALID_MODES.includes(value)
}

// Older sessions do not carry a mode. Keep existing karaoke behavior by default.
function getPartyMode(state) {
  return isPartyMode(state?.mode) ? state.mode : MODES.KARAOKE
}

function setPartyMode(state, mode) {
  if (!isPartyMode(mode)) return state
  if (getPartyMode(state) === mode) return state
  return { ...state, mode }
}

module.exports = { MODES, VALID_MODES, isPartyMode, getPartyMode, setPartyMode }
