const { MODES } = require('../shared/partyModes')
const { karaokeActionError } = require('../shared/partyMusicState')
const { getPartyMusicTable, readPartyMusic } = require('../shared/partyMusicTable')
const { getPresenceTable } = require('../shared/presenceTable')
const { readParty, changeParty, changeViewer, isViewer, hasViewer } = require('../shared/partyTable')
const { REACTIONS, THEMES, validAudioLevels } = require('../generated/party.cjs')
const { issueTicket, rejectedReaction, snapshot, validId } = require('../shared/realtime')

const hostEmail = (process.env.KARAOKE_HOST_EMAIL || 'freek@freekbos.de').toLowerCase()
const relayUrl = process.env.KARAOKE_REALTIME_URL
const relaySecret = process.env.KARAOKE_REALTIME_SECRET
const realtimeEnabled = Boolean(relayUrl && relaySecret)

function isHost(req) {
  try {
    const principal = JSON.parse(Buffer.from(req.headers['x-ms-client-principal'], 'base64').toString('utf8'))
    return principal.identityProvider === 'aad' && principal.userDetails?.toLowerCase() === hostEmail
  } catch {
    return false
  }
}

function isValidAction(action) {
  if (!action || typeof action !== 'object') return false
  switch (action.type) {
    case 'battle.challenge':
      return validId(action.entryId) && validId(action.deviceId) &&
        typeof action.singerName === 'string' && Boolean(action.singerName.trim())
    case 'battle.setFighter':
      return validId(action.deviceId) && ['male', 'female'].includes(action.fighter)
    case 'battle.respond':
      return validId(action.battleId) && validId(action.deviceId) && ['accept', 'decline'].includes(action.choice)
    case 'battle.vote':
      return validId(action.battleId) && validId(action.deviceId) && [0, 1].includes(action.singer)
    case 'battle.handoff':
      return validId(action.battleId) && [0, 1, 'both'].includes(action.singer)
    case 'battle.openVote':
    case 'battle.closeVote':
      return validId(action.battleId)
    case 'queue.enqueue':
      return validId(action.songId) && validId(action.deviceId) && typeof action.singerName === 'string' && Boolean(action.singerName.trim())
    case 'queue.dismissReady':
      return validId(action.entryId) && validId(action.deviceId) && validId(action.readyToken)
    case 'reaction.send':
      return validId(action.entryId) && REACTIONS.some(({ key }) => key === action.emoji)
    case 'queue.move':
      return validId(action.entryId) && ['up', 'down'].includes(action.direction)
    case 'queue.reorder':
      return validId(action.entryId) && validId(action.targetEntryId)
    case 'queue.ready':
      return validId(action.entryId) && typeof action.ready === 'boolean'
    case 'queue.remove':
    case 'playback.startEntry':
    case 'queue.removeOwn':
    case 'queue.skip':
      return validId(action.entryId)
    case 'theme.set':
      return THEMES.some(({ id }) => id === action.themeId)
    case 'leaderboard.setVisible':
      return typeof action.visible === 'boolean'
    case 'audio.setLevels':
      return validAudioLevels(action.levels)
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
    const host = isHost(req)
    if (req.method === 'GET') {
      if (req.query?.realtime === '1') {
        if (!realtimeEnabled) { reply(200, { enabled: false }); return }
        if (!validId(deviceId)) { reply(400, { error: 'invalid_device' }); return }
        const role = req.query.role === 'host' && host ? 'host' : req.query.role === 'video' ? 'video' : 'artist'
        const url = new URL('/live', relayUrl)
        url.protocol = url.protocol === 'http:' ? 'ws:' : 'wss:'
        reply(200, { enabled: true, url: url.href, ticket: issueTicket(relaySecret, deviceId, role) })
        return
      }
      const current = await readParty(await getPresenceTable())
      if (req.headers['x-karaoke-revision'] === String(current.revision)) { reply(204); return }
      reply(200, snapshot(current, deviceId, host))
      return
    }

    let action = req.body
    if (action?.type === 'video.claim' || action?.type === 'video.release') {
      if (!validId(action.viewerId)) { reply(400, { error: 'invalid_viewer' }); return }
      const accepted = await changeViewer(await getPresenceTable(), action.viewerId, action.type === 'video.release')
      reply(accepted ? 200 : 409, { accepted })
      return
    }
    if (!isValidAction(action)) { reply(400, { error: 'invalid_action' }); return }

    // Never trust a client-supplied device identity for battle participation or voting.
    if (['battle.challenge', 'battle.challenge', 'battle.setFighter', 'battle.respond', 'battle.vote'].includes(action.type)) {
      if (!validId(deviceId)) { reply(400, { error: 'invalid_device' }); return }
      action = { ...action, deviceId }
    }
    if (action.type === 'queue.removeOwn') {
      if (!validId(deviceId)) { reply(400, { error: 'invalid_device' }); return }
      action = { type: action.type, entryId: action.entryId, deviceId }
    }
    if (action.type === 'reaction.send') {
      if (!validId(deviceId)) { reply(400, { error: 'invalid_device' }); return }
      action = { type: action.type, entryId: action.entryId, emoji: action.emoji, deviceId }
    }

    const artistAction = ['queue.enqueue', 'queue.dismissReady', 'queue.removeOwn', 'reaction.send', 'battle.setFighter', 'battle.respond', 'battle.vote'].includes(action.type)
    if (!artistAction && action.type !== 'playback.ended' && !host) {
      reply(403, { error: 'host_only' })
      return
    }

    const startsPlayback = ['playback.startNext', 'playback.startEntry'].includes(action.type)
    if (startsPlayback || action.type === 'queue.enqueue' || action.type === 'battle.challenge') {
      const { state: music } = await readPartyMusic(await getPartyMusicTable())
      if (action.type === 'queue.enqueue' || action.type === 'battle.challenge') action = { ...action, preParty: music.mode === MODES.PRE_PARTY }
      if (action.type === 'battle.challenge' && !action.preParty) { reply(409, { error: 'pre_party_only' }); return }
      const error = karaokeActionError(music, startsPlayback)
      if (error) {
        reply(409, { error })
        return
      }
    }

    if (action.type === 'playback.ended' && !(await isViewer(await getPresenceTable(), action.viewerId))) {
      reply(409, { error: 'viewer_inactive' })
      return
    }
    if (startsPlayback && !(await hasViewer(await getPresenceTable()))) {
      reply(409, { error: 'viewer_inactive' })
      return
    }
    if (realtimeEnabled) {
      try {
        const response = await fetch(new URL('/actions', relayUrl), {
          method: 'POST',
          headers: { authorization: 'Bearer ' + relaySecret, 'content-type': 'application/json' },
          body: JSON.stringify({ action, deviceId, host }),
          signal: AbortSignal.timeout(8_000),
          redirect: 'error',
        })
        reply(response.status, await response.json())
      } catch (error) {
        context.log.error(error)
        reply(503, { error: 'realtime_unavailable' })
      }
      return
    }
    const result = await changeParty(await getPresenceTable(), action)
    if (!result) { reply(503, { error: 'party_busy' }); return }
    if (action.type === 'reaction.send' && !result.accepted[0]) {
      const { status, body } = rejectedReaction(result, action, deviceId, host)
      reply(status, body)
      return
    }
    if (action.type === 'queue.enqueue' && !result.accepted[0]) { reply(409, { error: 'song_not_queued' }); return }
    if (action.type === 'queue.removeOwn' && !result.accepted[0]) { reply(409, { error: 'song_not_removed' }); return }
    if (action.type === 'playback.startEntry' && !result.accepted[0]) { reply(409, { error: 'song_not_started' }); return }
    reply(200, snapshot(result, deviceId, host))
  } catch (error) {
    context.log.error(error)
    reply(500, { error: 'party_unavailable' })
  }
}
