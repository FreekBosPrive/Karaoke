const { createHmac, timingSafeEqual } = require('node:crypto')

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
  const { catalog: _catalog, ...party } = state
  return {
    revision,
    state: {
      ...party,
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

module.exports = { issueTicket, matches, snapshot, validId, verifyTicket }
