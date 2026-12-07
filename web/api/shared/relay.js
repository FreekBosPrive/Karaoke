const { createServer } = require('node:http')
const { WebSocket, WebSocketServer } = require('ws')
const { validAudioLevels } = require('../generated/party.cjs')
const { getPresenceTable } = require('./presenceTable')
const { changePartyBatch, isViewer, readParty } = require('./partyTable')
const { matches, rejectedReaction, snapshot, validId, verifyTicket } = require('./realtime')

const maxBacklog = 512
const presenceTtl = 6_000

function createRelay({ secret, origin, getTable = getPresenceTable, lookupSong }) {
  if (!secret || !origin) throw new Error('Realtime secret and origin are required')

  const sockets = new WebSocketServer({ noServer: true, maxPayload: 4096 })
  const people = new Map()
  const pending = []
  let latest
  let draining = false
  let scheduled = false
  let initialRead
  let presenceExpiry

  function send(socket, value) {
    if (socket.readyState !== WebSocket.OPEN) return
    if (socket.bufferedAmount > 512_000) { socket.terminate(); return }
    socket.send(JSON.stringify(value))
  }

  function sendPresence(socket) {
    if (socket.identity?.role !== 'host') return
    send(socket, { type: 'presence', people: Array.from(people.values(), ({ deviceId, displayName }) => ({ deviceId, displayName })) })
  }

  function broadcastPresence() {
    for (const socket of sockets.clients) sendPresence(socket)
  }

  function schedulePresenceExpiry() {
    clearTimeout(presenceExpiry)
    let nextExpiry = Infinity
    for (const person of people.values()) nextExpiry = Math.min(nextExpiry, person.lastSeen + presenceTtl)
    if (!Number.isFinite(nextExpiry)) return

    presenceExpiry = setTimeout(() => {
      const cutoff = Date.now() - presenceTtl
      let changed = false
      for (const [deviceId, person] of people) {
        if (person.lastSeen > cutoff) continue
        people.delete(deviceId)
        changed = true
      }
      if (changed) broadcastPresence()
      schedulePresenceExpiry()
    }, Math.max(1, nextExpiry - Date.now())).unref()
  }

  function broadcastState(result) {
    for (const socket of sockets.clients) {
      if (socket.identity) sendState(socket, result)
    }
  }

  function sendState(socket, result) {
    const { deviceId, role } = socket.identity
    send(socket, { type: 'state', ...snapshot(result, deviceId, role === 'host') })
  }

  function enqueue(action) {
    if (pending.length >= maxBacklog) return Promise.resolve(null)
    return new Promise(resolve => {
      pending.push({ action, resolve })
      if (draining || scheduled) return
      scheduled = true
      setTimeout(drain, action.type === 'reaction.send' ? 8 : 0)
    })
  }

  async function drain() {
    scheduled = false
    draining = true
    try {
      while (pending.length) {
        const firstControl = pending.findIndex(({ action }) => action.type !== 'reaction.send')
        const count = firstControl === 0 ? 1 : Math.min(64, firstControl < 0 ? pending.length : firstControl)
        const batch = pending.splice(0, count)
        try {
          const result = await changePartyBatch(await getTable(), batch.map(({ action }) => action), lookupSong)
          if (result) {
            latest = result
            if (result.accepted.some(Boolean)) broadcastState(result)
          }
          batch.forEach(({ resolve }, index) => resolve(result && { result, accepted: result.accepted[index] }))
        } catch (error) {
          console.error('Realtime state write failed:', error.message)
          batch.forEach(({ resolve }) => resolve(null))
        }
      }
    } finally {
      draining = false
    }
  }

  function json(response, status, value) {
    response.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' })
    response.end(JSON.stringify(value))
  }

  const server = createServer(async (request, response) => {
    if (request.method === 'GET' && request.url === '/health') {
      json(response, 200, { ok: true })
      return
    }
    if (request.method === 'GET' && request.url === '/ready') {
      try {
        await readParty(await getTable())
        json(response, 200, { ok: true })
      } catch {
        json(response, 503, { ok: false })
      }
      return
    }
    if (request.method !== 'POST' || request.url !== '/actions') { json(response, 404, {}); return }
    if (!matches('Bearer ' + secret, request.headers.authorization)) { json(response, 403, {}); return }
    try {
      const chunks = []
      let size = 0
      for await (const chunk of request) {
        size += chunk.length
        if (size > 8192) { json(response, 413, { error: 'action_too_large' }); return }
        chunks.push(chunk)
      }
      const { action, deviceId, host } = JSON.parse(Buffer.concat(chunks).toString('utf8'))
      if (!action || typeof action.type !== 'string') { json(response, 400, { error: 'invalid_action' }); return }
      if (action.type === 'leaderboard.setVisible' || action.type === 'audio.setLevels') {
        if (host !== true) { json(response, 403, { error: 'forbidden' }); return }
        const valid = action.type === 'audio.setLevels' ? validAudioLevels(action.levels) : typeof action.visible === 'boolean'
        if (!valid) { json(response, 400, { error: 'invalid_action' }); return }
      }
      const battleArtist = ['battle.challenge', 'battle.setFighter', 'battle.respond', 'battle.vote'].includes(action.type)
      const battleHost = ['battle.handoff', 'battle.openVote', 'battle.closeVote'].includes(action.type)
      if (battleHost && host !== true) { json(response, 403, { error: 'forbidden' }); return }
      if (battleArtist && !validId(deviceId)) { json(response, 400, { error: 'invalid_device' }); return }
      const bindDevice = action.type === 'queue.removeOwn' || action.type === 'reaction.send' || battleArtist
      if (bindDevice && (!validId(deviceId) || (!battleArtist && !validId(action.entryId)))) {
        json(response, 400, { error: 'invalid_action' })
        return
      }
      const outcome = await enqueue(bindDevice ? { ...action, deviceId } : action)
      if (!outcome) { json(response, 503, { error: 'party_busy' }); return }
      if (action.type === 'reaction.send' && !outcome.accepted) {
        const { status, body } = rejectedReaction(outcome.result, action, deviceId, host === true)
        json(response, status, body)
        return
      }
      if (action.type === 'queue.enqueue' && !outcome.accepted) { json(response, 409, { error: 'song_not_queued' }); return }
      if (action.type === 'queue.removeOwn' && !outcome.accepted) { json(response, 409, { error: 'song_not_removed' }); return }
      if (action.type === 'playback.startEntry' && !outcome.accepted) { json(response, 409, { error: 'song_not_started' }); return }
      json(response, 200, snapshot(outcome.result, deviceId, host === true))
    } catch {
      json(response, 400, { error: 'invalid_action' })
    }
  })

  server.on('upgrade', (request, socket, head) => {
    if (request.url !== '/live' || request.headers.origin !== origin) {
      socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n')
      return
    }
    sockets.handleUpgrade(request, socket, head, client => sockets.emit('connection', client))
  })

  sockets.on('connection', socket => {
    socket.alive = true
    let lastProgressAt = 0
    let viewerCheck
    const authTimeout = setTimeout(() => socket.close(1008, 'Ticket required'), 5000)
    socket.on('error', () => socket.terminate())
    socket.on('close', () => clearTimeout(authTimeout))
    socket.on('pong', () => { socket.alive = true })
    socket.on('message', async bytes => {
      let message
      try { message = JSON.parse(bytes.toString()) } catch { socket.close(1008); return }
      if (!message || typeof message !== 'object') { socket.close(1008); return }
      if (!socket.identity) {
        const identity = message.type === 'auth' && verifyTicket(secret, message.ticket)
        if (!identity) { socket.close(1008, 'Invalid ticket'); return }
        clearTimeout(authTimeout)
        socket.identity = identity
        try {
          if (!latest) {
            initialRead ??= getTable().then(readParty).finally(() => { initialRead = undefined })
            const current = await initialRead
            latest ??= current
          }
          sendState(socket, latest)
          sendPresence(socket)
        } catch {
          socket.close(1011, 'State unavailable')
        }
        return
      }
      if (message.type === 'probe') { send(socket, { type: 'pong' }); return }
      if (message.type === 'progress' || message.type === 'party.progress') {
        const { type, entryId, position, duration, viewerId } = message
        const matchesPlayback = () => type === 'party.progress'
          ? latest?.state.isPlaying === false
          : latest?.state.isPlaying && latest.state.nowPlayingEntryId === entryId
        if (socket.identity.role !== 'video' || !validId(viewerId) || !validId(entryId) || !matchesPlayback() ||
            !Number.isFinite(position) || !Number.isFinite(duration) || duration <= 0 || position < 0 || position > duration) return
        const now = Date.now()
        if (now - lastProgressAt < 500) return
        lastProgressAt = now
        if (!viewerCheck || viewerCheck.viewerId !== viewerId || viewerCheck.expiresAt <= now) {
          viewerCheck = { viewerId, expiresAt: now + 8000, allowed: getTable().then(table => isViewer(table, viewerId)).catch(() => false) }
        }
        if (!(await viewerCheck.allowed) || lastProgressAt !== now || socket.readyState !== WebSocket.OPEN || !matchesPlayback()) return
        for (const host of sockets.clients) {
          if (host.identity?.role === 'host') send(host, { type, entryId, position, duration })
        }
        return
      }
      if (socket.identity.role !== 'artist' || message.type !== 'heartbeat' || typeof message.displayName !== 'string') return
      const { deviceId } = socket.identity
      const displayName = message.displayName.trim().slice(0, 80)
      const changed = people.get(deviceId)?.displayName !== displayName
      people.set(deviceId, { deviceId, displayName, lastSeen: Date.now() })
      if (changed) broadcastPresence()
      schedulePresenceExpiry()
    })
  })

  const keepAlive = setInterval(() => {
    for (const socket of sockets.clients) {
      if (!socket.alive) { socket.terminate(); continue }
      socket.alive = false
      socket.ping()
    }
  }, 20_000).unref()

  server.on('close', () => { clearTimeout(presenceExpiry); clearInterval(keepAlive) })
  return { server, sockets }
}

if (require.main === module) {
  const { server } = createRelay({ secret: process.env.KARAOKE_REALTIME_SECRET, origin: process.env.KARAOKE_WEB_ORIGIN })
  server.listen(Number(process.env.PORT ?? 8080), '0.0.0.0')
}

module.exports = { createRelay }
