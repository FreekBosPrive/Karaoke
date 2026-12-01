const assert = require('node:assert/strict')
const { once } = require('node:events')
const { test } = require('node:test')
const { setTimeout: delay } = require('node:timers/promises')
const { WebSocket } = require('ws')
const { createRelay } = require('./relay')
const { issueTicket } = require('./realtime')
const { REACTIONS } = require('../generated/party.cjs')

const origin = 'https://karaoke.freekbos.de'
const secret = 'local-test-key'
const song = { id: 'song_test01', youtubeId: 'song_test01', title: 'Test Song', artist: 'Test Artist' }

function receive(socket, predicate, timeoutMs = 3500) {
  return new Promise((resolve, reject) => {
    function onMessage(bytes) {
      const message = JSON.parse(bytes.toString())
      if (!predicate(message)) return
      clearTimeout(timeout)
      socket.off('message', onMessage)
      resolve(message)
    }
    const timeout = setTimeout(() => {
      socket.off('message', onMessage)
      reject(new Error('WebSocket message timed out'))
    }, timeoutMs)
    socket.on('message', onMessage)
  })
}

test('62 connections, a 40-tap burst, private presence/Get Ready and snapshot recovery', { timeout: 15_000 }, async context => {
  let writes = 0
  const rows = new Map()
  const table = {
    async getEntity(partition, key) {
      await delay(8)
      const row = rows.get(key)
      if (!row) throw Object.assign(new Error('missing'), { statusCode: 404 })
      return row
    },
    async createEntity(entity) { await this.updateEntity(entity) },
    async updateEntity(entity) {
      await delay(8)
      writes++
      rows.set(entity.rowKey, { ...entity, etag: String(writes) })
    },
  }
  let catalogLookups = 0
  const { server, sockets } = createRelay({ secret, origin, getTable: async () => table, lookupSong: async id => {
    catalogLookups++
    return id === song.id ? song : undefined
  } })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const address = `127.0.0.1:${server.address().port}`
  const clients = new Set()
  context.after(() => {
    for (const client of clients) client.terminate()
    for (const socket of sockets.clients) socket.terminate()
    server.closeAllConnections()
    server.close()
  })

  async function connect(deviceId, role) {
    const client = new WebSocket(`ws://${address}/live`, { origin })
    clients.add(client)
    await once(client, 'open')
    const initial = receive(client, message => message.type === 'state')
    client.send(JSON.stringify({ type: 'auth', ticket: issueTicket(secret, deviceId, role) }))
    return { client, initial: await initial }
  }

  function act(action, deviceId = 'host', key = secret) {
    return fetch(`http://${address}/actions`, {
      method: 'POST', headers: { authorization: 'Bearer ' + key, 'content-type': 'application/json' },
      body: JSON.stringify({ action, deviceId }),
    })
  }

  const [host, video, ...artists] = await Promise.all([
    connect('host', 'host'), connect('video', 'video'),
    ...Array.from({ length: 60 }, (_, index) => connect(`phone-${index}`, 'artist')),
  ])
  assert.equal(sockets.clients.size, 62)
  const hostPresence = receive(host.client, message => message.type === 'presence' && message.people.length === 60)
  let unauthorisedPresence = false
  artists[0].client.on('message', bytes => { unauthorisedPresence ||= JSON.parse(bytes).type === 'presence' })
  artists.forEach(({ client }, index) => client.send(JSON.stringify({ type: 'heartbeat', displayName: `Singer ${index}` })))
  assert.equal((await hostPresence).people.length, 60)
  assert.equal(unauthorisedPresence, false)
  const presenceStarted = performance.now()
  const expiry = receive(host.client, message => message.type === 'presence' && message.people.length === 0, 7500)

  assert.equal((await act({ type: 'party.reset' }, 'host', 'invalid')).status, 403)
  const enqueue = { type: 'queue.enqueue', songId: song.id, singerName: 'Singer 0', deviceId: 'phone-0' }
  assert.equal((await act({ ...enqueue, songId: 'missing0001' })).status, 409)
  const queued = await (await act(enqueue)).json()
  assert.deepEqual(queued.state.queue[0].song, song)
  assert.equal(queued.state.catalog, undefined)
  const entryId = queued.state.queue[0].id
  const readyForSinger = receive(artists[0].client, message => message.state?.queue[0]?.readyToken)
  const readyForOthers = receive(artists[1].client, message => message.type === 'state' && message.revision === queued.revision + 1)
  const readyForHost = receive(host.client, message => message.state?.queue[0]?.readyToken)
  assert.equal((await act({ type: 'queue.ready', entryId, ready: true })).status, 200)
  assert.equal((await readyForSinger).state.queue[0].singerDeviceId, 'phone-0')
  assert.equal((await readyForOthers).state.queue[0].singerDeviceId, undefined)
  assert.equal((await readyForOthers).state.queue[0].readyToken, undefined)
  assert.ok((await readyForHost).state.queue[0].readyToken)
  const reaction = { type: 'reaction.send', emoji: 'fire', deviceId: 'phone-0', entryId }
  assert.equal((await act(reaction)).status, 409)
  assert.equal((await act({ type: 'playback.startNext' })).status, 200)
  assert.equal((await act({ type: 'queue.removeOwn', entryId }, 'phone-0')).status, 409)

  const burst = Array.from({ length: 40 }, (_, index) => REACTIONS[index % REACTIONS.length])
  const expectedScore = burst.reduce((sum, item) => sum + item.weight, 0)
  const start = performance.now()
  const writeCount = writes
  const scores = []
  const finalScore = receive(video.client, message => {
    if (message.state?.nowPlayingEntryId !== entryId) return false
    while (scores.length < message.state.recentReactions.length) scores.push(performance.now() - start)
    return message.state.recentReactions.length === burst.length
  })
  const replies = await Promise.all(burst.map(({ key }, index) => act({ ...reaction, emoji: key, deviceId: `phone-${index}` })))
  assert.ok(replies.every(reply => reply.ok))
  await Promise.all(replies.map(reply => reply.arrayBuffer()))
  const result = await finalScore
  assert.equal(result.state.score, expectedScore)
  assert.equal(result.state.recentReactions.length, 40)
  assert.equal(new Set(result.state.recentReactions.map(event => event.id)).size, 40)
  assert.deepEqual(result.state.recentReactions.map(event => event.emoji).sort(), burst.map(({ key }) => key).sort())
  assert.ok(writes - writeCount < 10, 'a burst should not require one write per reaction')
  context.diagnostic(`Local relay p95: ${Math.round(scores[37])} ms (${writes - writeCount} writes for 40 taps; simulated storage)`)

  await act({ type: 'playback.stop' })
  assert.equal((await act(reaction)).status, 409)
  const recovered = await connect('phone-reconnected', 'artist')
  assert.equal(recovered.initial.state.leaderboard[0].score, expectedScore)
  assert.equal(recovered.initial.state.leaderboard[0].songTitle, 'Test Artist — Test Song')
  assert.equal(catalogLookups, 2)

  const second = await (await act({ ...enqueue, deviceId: 'phone-2' }, 'phone-2')).json()
  const waitingEntryId = second.state.queue.at(-1).id
  const removal = { type: 'queue.removeOwn', entryId: waitingEntryId, deviceId: 'phone-2' }
  assert.equal((await act(removal, 'phone-1')).status, 409)
  assert.equal((await act(removal, undefined)).status, 409)
  assert.equal((await act(removal, '')).status, 400)
  const updatedQueue = receive(artists[1].client, message => message.state?.queue.every(entry => entry.id !== waitingEntryId))
  assert.equal((await act(removal, 'phone-2')).status, 200)
  assert.equal((await updatedQueue).state.queue.length, 1)
  assert.equal((await act(removal, 'phone-2')).status, 409)
  await expiry
  assert.ok(performance.now() - presenceStarted >= 5900, 'artists stay listed until two heartbeats are missed')
})
