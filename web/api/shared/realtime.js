const { createHmac, timingSafeEqual } = require('node:crypto')
const { readBurst } = require('../generated/party.cjs')

const validId = value => typeof value === 'string' && /^[a-zA-Z0-9_-]{1,100}$/.test(value)

function signature(payload, secret) {
  return createHmac('sha256', secret).update(payload).digest('base64url')
}

function matches(expected, actual) {
  if (typeof actual !== 'string') return false
  const expectedBytes = Buffer.from(expected)
  const actualBytes = Buffer.from(actual)
  return expectedBytes.length === actualBytes.length && timingSafeEqual(expectedBytes, actualBytes)
}

function issueTicket(secret, deviceId, role) {
  const payload = Buffer.from(JSON.stringify({ deviceId, role, exp: Date.now() + 60_000 })).toString('base64url')
  return `${payload}.${signature(payload, secret)}`
}

function verifyTicket(secret, ticket) {
  if (typeof ticket !== 'string' || ticket.length > 512) return null
  const [payload, digest, extra] = ticket.split('.')
  if (!payload || extra !== undefined || !matches(signature(payload, secret), digest)) return null
  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'))
    if (validId(data.deviceId) && ['artist', 'host', 'video'].includes(data.role) && data.exp > Date.now()) return data
  } catch {
    return null
  }
  return null
}

function snapshot({ state, revision }, deviceId, isHost = false) {
  const { catalog: _catalog, battleGuests: _battleGuests, reactionBursts, history, ...party } = state
  const serverTime = Date.now()
  const buffer = getReactionBurst(reactionBursts, deviceId)
  return {
    revision,
    serverTime,
    state: {
      ...party,
      history: isHost ? history.map(({ singerDeviceId: _singerDeviceId, ...entry }) => entry) :
        deviceId ? history.filter(entry => entry.singerDeviceId === deviceId && state.leaderboard.some(rank => rank.id === entry.id)) : [],
      reactionBurst: readBurst(buffer, serverTime).charge > 0 ? buffer : undefined,
      queue: state.queue.map(({ singerDeviceId, readyToken, ...entry }) => {
        const ownsEntry = Boolean(deviceId) && singerDeviceId === deviceId
        return {
          ...entry,
          canNotify: Boolean(singerDeviceId),
          singerDeviceId: ownsEntry ? singerDeviceId : undefined,
          readyToken: isHost || ownsEntry ? readyToken : undefined,
        }
      }),
    },
  }
}

function getReactionBurst(buffers, deviceId) {
  return deviceId && buffers && Object.hasOwn(buffers, deviceId) ? buffers[deviceId] : undefined
}

function rejectedReaction(result, action, deviceId, host) {
  const { state } = result
  const locked = state.isPlaying && state.nowPlayingEntryId === action.entryId &&
    readBurst(getReactionBurst(state.reactionBursts, deviceId), Date.now()).locked
  return {
    status: locked ? 429 : 409,
    body: { ...snapshot(result, deviceId, host), error: locked ? 'reaction_cooldown' : 'performance_inactive' },
  }
}

module.exports = { issueTicket, matches, rejectedReaction, snapshot, validId, verifyTicket }
