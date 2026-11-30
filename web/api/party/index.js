const { getPresenceTable } = require('../shared/presenceTable')
const { readParty, changeParty, changeViewer, isViewer } = require('../shared/partyTable')
const { REACTIONS, THEMES } = require('../generated/party.cjs')

const hostEmail = (process.env.KARAOKE_HOST_EMAIL || 'freek@freekbos.de').toLowerCase()
const validId = (value) => typeof value === 'string' && /^[a-zA-Z0-9_-]{1,100}$/.test(value)

function isHost(req) {
  try {
    const principal = JSON.parse(Buffer.from(req.headers['x-ms-client-principal'], 'base64').toString('utf8'))
    return principal.identityProvider === 'aad' && principal.userDetails?.toLowerCase() === hostEmail
  } catch {
    return false
  }
}

function snapshot({ state, revision }, deviceId) {
  const { catalog: _catalog, ...party } = state
  return {
    revision,
    state: {
      ...party,
      queue: state.queue.map(({ singerDeviceId, ...entry }) => ({
        ...entry,
        canNotify: Boolean(singerDeviceId),
        singerDeviceId: singerDeviceId === deviceId ? singerDeviceId : undefined,
      })),
    },
  }
}

function isValidAction(action) {
  if (!action || typeof action !== 'object') return false
  switch (action.type) {
    case 'queue.enqueue':
      return validId(action.songId) && validId(action.deviceId) && typeof action.singerName === 'string' && Boolean(action.singerName.trim())
    case 'queue.dismissReady':
      return validId(action.entryId) && validId(action.deviceId) && validId(action.readyToken)
    case 'reaction.send':
      return validId(action.entryId) && validId(action.deviceId) && REACTIONS.some(({ key }) => key === action.emoji)
    case 'queue.move':
      return validId(action.entryId) && ['up', 'down'].includes(action.direction)
    case 'queue.ready':
      return validId(action.entryId) && typeof action.ready === 'boolean'
    case 'queue.remove':
    case 'queue.skip':
      return validId(action.entryId)
    case 'theme.set':
      return THEMES.some(({ id }) => id === action.themeId)
    case 'playback.startNext':
    case 'playback.stop':
    case 'party.reset':
      return true
    case 'playback.ended':
      return validId(action.entryId) && validId(action.viewerId)
    default:
      return false
  }
}

module.exports = async function (context, req) {
  const reply = (status, jsonBody) => {
    context.res = {
      status,
      headers: { 'cache-control': 'no-store', 'content-type': 'application/json' },
      body: jsonBody === undefined ? undefined : JSON.stringify(jsonBody),
    }
  }

  try {
    const deviceId = req.headers['x-karaoke-device']
    if (req.method === 'GET') {
      const current = await readParty(await getPresenceTable())
      if (req.headers['x-karaoke-revision'] === String(current.revision)) { reply(204); return }
      reply(200, snapshot(current, deviceId))
      return
    }

    const action = req.body
    if (action?.type === 'video.claim' || action?.type === 'video.release') {
      if (!validId(action.viewerId)) { reply(400, { error: 'invalid_viewer' }); return }
      const accepted = await changeViewer(await getPresenceTable(), action.viewerId, action.type === 'video.release')
      reply(accepted ? 200 : 409, { accepted })
      return
    }
    if (!isValidAction(action)) { reply(400, { error: 'invalid_action' }); return }

    const artistAction = ['queue.enqueue', 'queue.dismissReady', 'reaction.send'].includes(action.type)
    if (!artistAction && action.type !== 'playback.ended' && !isHost(req)) {
      reply(403, { error: 'host_only' })
      return
    }

    const table = await getPresenceTable()
    if (action.type === 'playback.ended' && !(await isViewer(table, action.viewerId))) {
      reply(409, { error: 'viewer_inactive' })
      return
    }
    const result = await changeParty(table, action)
    if (!result) { reply(503, { error: 'party_busy' }); return }
    reply(200, snapshot(result, deviceId))
  } catch (error) {
    context.log.error(error)
    reply(500, { error: 'party_unavailable' })
  }
}
