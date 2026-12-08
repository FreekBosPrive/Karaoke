const assert = require('node:assert/strict')
const { once } = require('node:events')
const { test } = require('node:test')
const { setTimeout: delay } = require('node:timers/promises')
const { WebSocket } = require('ws')
const { createRelay } = require('./relay')
const { issueTicket, snapshot } = require('./realtime')
const { createDefaultState, normalizeScores, REACTIONS, readBurst, reduce, restoreParty } = require('../generated/party.cjs')
const { changeViewer, readParty } = require('./partyTable')

const origin = 'https://karaoke.freekbos.de'
const secret = 'local-test-key'
const song = { id: 'song_test01', youtubeId: 'song_test01', title: 'Test Song', artist: 'Test Artist' }

function battleQueue() {
  const queued = reduce(createDefaultState(), { type: 'queue.enqueue', songId: song.id, singerName: 'First', deviceId: 'first' }, song)
  const challenge = { type: 'battle.challenge', deviceId: 'second', singerName: 'Second', entryId: queued.queue[0].id }
  return { challenge, invited: reduce(queued, challenge) }
}

test('battle portraits follow the selected guest ID, not the typed name', () => {
  const registered = reduce(createDefaultState(), { type: 'battle.setFighter', deviceId: 'first', fighter: 'female', guestId: 'stefania-cirone' })
  const queued = reduce(registered, { type: 'queue.enqueue', songId: song.id, singerName: 'Stefania Cirone', deviceId: 'first' }, song)
  const invited = reduce(queued, { type: 'queue.enqueue', songId: song.id, singerName: 'Stefania Cirone', deviceId: 'second' }, song)
  const challenged = reduce(queued, { type: 'battle.challenge', entryId: queued.queue[0].id, singerName: 'Second', deviceId: 'second' })
  for (const state of [invited, challenged]) {
    const publicState = snapshot({ state, revision: 1 }, 'second').state
    assert.deepEqual(publicState.battles[0].singers.map(singer => singer.guestId), ['stefania-cirone', undefined])
    assert.equal(Object.hasOwn(publicState, 'battleGuests'), false)
  }
  const custom = reduce(registered, { type: 'battle.setFighter', deviceId: 'first', fighter: 'male' })
  assert.deepEqual(custom.battleGuests, {})
  assert.equal(reduce(registered, { type: 'party.reset' }).battleGuests, undefined)
})

test('withdrawn or incomplete battles do not reserve an ordinary karaoke request', () => {
  const { challenge, invited } = battleQueue()
  const partner = invited.queue.find(entry => entry.singerDeviceId === 'second')
  for (const type of ['queue.remove', 'queue.removeOwn', 'queue.skip']) {
    const withdrawn = reduce(invited, { type, entryId: partner.id, deviceId: 'second' })
    assert.equal(withdrawn.battles[0].status, 'declined')
    assert.equal(reduce(withdrawn, challenge).battles[1].status, 'inviting')
  }
  const playing = reduce(invited, { type: 'playback.startEntry', entryId: challenge.entryId })
  assert.equal(playing.battles[0].status, 'declined')
  assert.ok(playing.queue.some(entry => entry.id === partner.id && entry.status === 'queued'))
  const ended = reduce(playing, { type: 'playback.ended', entryId: challenge.entryId })
  assert.equal(ended.leaderboard[0].singerName, 'First')
})

test('declining an explicit challenge leaves both solo requests queued', () => {
  const { invited } = battleQueue()
  const declined = reduce(invited, { type: 'battle.respond', battleId: invited.battles[0].id, deviceId: 'first', choice: 'decline' })
  assert.equal(declined.battles[0].status, 'declined')
  assert.deepEqual(declined.queue.map(entry => [entry.singerDeviceId, entry.status]), [['first', 'queued'], ['second', 'queued']])
})

test('a confirmed battle moves, gets ready, and is removed as one host queue item', () => {
  const { invited } = battleQueue()
  const [first, second] = invited.queue
  const battleId = invited.battles[0].id
  const solo = { ...first, id: 'solo', singerName: 'Solo', singerDeviceId: 'solo' }
  const separated = { ...invited, queue: [first, solo, second] }
  const confirmed = ['first', 'second'].reduce((state, deviceId) => reduce(state, { type: 'battle.respond', battleId, deviceId, choice: 'accept' }), separated)
  const moved = reduce(confirmed, { type: 'queue.reorder', entryId: first.id, targetEntryId: solo.id })
  assert.deepEqual(moved.queue.map(entry => entry.id), [solo.id, first.id, second.id])
  const ready = reduce(moved, { type: 'queue.ready', entryId: first.id, ready: true })
  const [firstReady, secondReady] = ready.queue.slice(1)
  assert.ok(firstReady.readyToken && secondReady.readyToken)
  const dismissed = reduce(ready, { type: 'queue.dismissReady', entryId: second.id, deviceId: 'second', readyToken: secondReady.readyToken })
  assert.equal(dismissed.queue[1].readyToken, firstReady.readyToken)
  assert.equal(dismissed.queue[2].readyToken, undefined)
  const withdrawn = reduce(confirmed, { type: 'queue.removeOwn', entryId: second.id, deviceId: 'second' })
  assert.equal(withdrawn.battles[0].status, 'declined')
  assert.deepEqual(withdrawn.queue.map(entry => entry.id), [first.id, solo.id])
  const removed = reduce(confirmed, { type: 'queue.remove', entryId: first.id })
  assert.deepEqual(removed.queue.map(entry => entry.id), [solo.id])
})

test('battle reactions follow the handoff and only the winner receives the combined performance', () => {
  const { challenge, invited } = battleQueue()
  const battleId = invited.battles[0].id
  const confirmed = ['first', 'second'].reduce((state, deviceId) => reduce(state, { type: 'battle.respond', battleId, deviceId, choice: 'accept' }), invited)
  const playing = reduce(confirmed, { type: 'playback.startEntry', entryId: challenge.entryId })
  assert.equal(playing.queue.length, 1)
  const tap = { type: 'reaction.send', emoji: 'thumbsUp', deviceId: 'audience', entryId: challenge.entryId }
  const first = reduce(playing, tap, undefined, 100)
  const handoff = reduce(first, { type: 'battle.handoff', battleId, singer: 1 })
  assert.equal(handoff.battles[0].activeSinger, 1)
  const floored = reduce(handoff, { ...tap, emoji: 'puke' }, undefined, 200)
  assert.deepEqual(floored.battles[0].scores, [1, 0])
  const scored = reduce(reduce(floored, tap, undefined, 300), tap, undefined, 400)
  assert.deepEqual(scored.battles[0].scores, [1, 2])
  const end = { type: 'playback.ended', entryId: challenge.entryId }
  const result = reduce(scored, end)
  assert.equal(result.lastPerformance.singerName, 'Second')
  assert.equal(result.lastPerformance.score, 3)
  assert.equal(result.lastPerformance.songTitle, `${song.artist} — ${song.title}`)
  assert.equal(result.history[0].score, 3)
  assert.equal(result.leaderboard.length, 1)
  assert.equal(result.leaderboard[0].score, 3)
  assert.equal(result.leaderboard[0].singerName, 'Second')
  assert.deepEqual(reduce(result, end).leaderboard, result.leaderboard)
})

test('burst drains between taps and stays locked until completely empty', () => {
  const action = { type: 'reaction.send', emoji: 'neutral', deviceId: 'phone', entryId: 'playing' }
  const started = { ...createDefaultState(), isPlaying: true, nowPlayingEntryId: 'playing' }
  const first = reduce(started, action, undefined, 0)
  assert.equal(first.score, 0)
  assert.equal(first.recentReactions.length, 1)
  assert.deepEqual(readBurst(first.reactionBursts.phone, 975), { charge: 0.5, locked: false })
  let state = first
  for (let tap = 1; tap < 8; tap++) state = reduce(state, action, undefined, tap * 100)
  assert.equal(state.recentReactions.length, 8)
  assert.deepEqual(readBurst(state.reactionBursts.phone, 700), { charge: 8, locked: true })
  assert.equal(reduce(state, action, undefined, 5899), state)
  assert.equal(reduce(state, { ...action, entryId: 'stale' }, undefined, 5900), state)
  const otherReaction = reduce(state, { ...action, deviceId: 'other', emoji: 'puke' }, undefined, 900)
  assert.equal(otherReaction.recentReactions.at(-1).emoji, 'puke')
  assert.equal(otherReaction.score, 0)
  const next = reduce(state, action, undefined, 5900)
  assert.deepEqual(readBurst(next.reactionBursts.phone, 5900), { charge: 1, locked: false })
  assert.equal(next.recentReactions.length, 9)
})

test('negative reactions stop at zero without carrying a penalty into later taps', () => {
  const action = { type: 'reaction.send', emoji: 'puke', deviceId: 'phone', entryId: 'playing' }
  const started = { ...createDefaultState(), isPlaying: true, nowPlayingEntryId: 'playing', score: 5 }
  const reduced = reduce(started, action, undefined, 100)
  assert.equal(reduced.score, 1)
  const floored = reduce(reduced, action, undefined, 200)
  assert.equal(floored.score, 0)
  assert.equal(floored.recentReactions.length, 2)
  assert.equal(reduce(floored, { ...action, emoji: 'thumbsUp' }, undefined, 300).score, 1)
  const restored = normalizeScores({ ...started, score: -3, leaderboard: [{ score: -2 }, { score: 4 }] })
  assert.equal(restored.score, 0)
  assert.deepEqual(restored.leaderboard.map(entry => entry.score), [0, 4])
})

test('completed entries from a saved queue are restored to history', () => {
  const legacy = { id: 'legacy', songId: song.id, song, status: 'done', singerName: 'Legacy', readyToken: 'stale' }
  const waiting = { ...legacy, id: 'waiting', status: 'queued' }
  const restored = restoreParty({ ...createDefaultState(), queue: [legacy, waiting] })
  assert.deepEqual(restored.queue, [waiting])
  assert.equal(restored.history[0].id, legacy.id)
  assert.equal(restored.history[0].readyToken, undefined)
  assert.deepEqual(restoreParty(restored), restored)
})

test('finalized stage scores stay tied to their performance even outside the top 20', () => {
  const entry = { id: 'singing', songId: song.id, song, status: 'playing', singerName: 'Singer' }
  const leaderboard = Array.from({ length: 20 }, (_, index) => ({ id: `result-${index}`, score: 40 - index }))
  const started = { ...createDefaultState(), queue: [entry], isPlaying: true, nowPlayingEntryId: entry.id, leaderboard }
  const unranked = reduce({ ...started, score: 20 }, { type: 'playback.ended', entryId: entry.id }, undefined, 100)
  assert.equal(unranked.lastPerformance.id, entry.id)
  assert.equal(unranked.lastPerformance.score, 20)
  assert.equal(unranked.score, 0)
  assert.deepEqual(unranked.leaderboard, leaderboard)

  const tied = reduce({ ...started, score: 40 }, { type: 'playback.ended', entryId: entry.id }, undefined, 200)
  assert.equal(tied.leaderboard[0].id, leaderboard[0].id)
  assert.deepEqual(tied.leaderboard[1], tied.lastPerformance)
  assert.equal(reduce(tied, { type: 'party.reset' }).lastPerformance, undefined)
})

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
      body: JSON.stringify({ action, deviceId, host: deviceId === 'host' }),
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
  assert.equal(video.initial.state.leaderboardVisible, false)
  const showBoard = { type: 'leaderboard.setVisible', visible: true }
  assert.equal((await act(showBoard, 'phone-0')).status, 403)
  assert.equal((await act({ ...showBoard, visible: 'true' })).status, 400)
  const boardShown = receive(video.client, message => message.state?.leaderboardVisible === true)
  assert.equal((await act(showBoard)).status, 200)
  assert.equal((await boardShown).state.isPlaying, false)
  const boardHidden = receive(video.client, message => message.state?.leaderboardVisible === false)
  assert.equal((await act({ ...showBoard, visible: false })).status, 200)
  assert.equal((await boardHidden).state.lastPerformance, undefined)
  assert.deepEqual(video.initial.state.audioLevels, { youtube: 80, boom: 50, applause: 50, idle: 35, previewSeconds: 10, fadeSeconds: 2, idleMusicEnabled: true })
  const setAudio = { type: 'audio.setLevels', levels: { youtube: 0, boom: 65, applause: 85, idle: 35, previewSeconds: 20, fadeSeconds: 8, idleMusicEnabled: false } }
  assert.equal((await act(setAudio, 'phone-0')).status, 403)
  assert.equal((await act({ ...setAudio, levels: { ...setAudio.levels, boom: 101 } })).status, 400)
  assert.equal((await act({ ...setAudio, levels: { ...setAudio.levels, idle: -1 } })).status, 400)
  assert.equal((await act({ ...setAudio, levels: { ...setAudio.levels, idleMusicEnabled: 'false' } })).status, 400)
  assert.equal((await act({ ...setAudio, levels: { ...setAudio.levels, previewSeconds: 4 } })).status, 400)
  assert.equal((await act({ ...setAudio, levels: { ...setAudio.levels, previewSeconds: 15 } })).status, 400)
  const changedAudio = receive(video.client, message => message.state?.audioLevels.youtube === 0)
  assert.equal((await act(setAudio)).status, 200)
  const stageAudio = (await changedAudio).state
  assert.deepEqual(stageAudio.audioLevels, setAudio.levels)
  assert.deepEqual(restoreParty(stageAudio).audioLevels, setAudio.levels)
  assert.equal(restoreParty({ ...stageAudio, audioLevels: { youtube: 80, boom: 50, applause: 50 } }).audioLevels.idleMusicEnabled, true)
  assert.deepEqual(reduce(stageAudio, { type: 'party.reset' }).audioLevels, setAudio.levels)
  assert.deepEqual(reduce(stageAudio, { type: 'audio.setLevels', levels: { youtube: 80, boom: 50, applause: 50 } }).audioLevels,
    { youtube: 80, boom: 50, applause: 50, idle: 35, previewSeconds: 20, fadeSeconds: 8, idleMusicEnabled: false })
  const cut = receive(video.client, message => message.state?.audioLevels.fadeSeconds === 0 && message.state.audioLevels.idleMusicEnabled)
  assert.equal((await act({ ...setAudio, levels: { ...setAudio.levels, fadeSeconds: 0, idleMusicEnabled: true } })).status, 200)
  assert.equal((await cut).state.audioLevels.previewSeconds, 20)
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
  assert.equal((await act(reaction, 'phone-0')).status, 409)
  assert.equal((await act({ type: 'playback.startNext' })).status, 200)
  assert.equal((await act({ type: 'queue.removeOwn', entryId }, 'phone-0')).status, 409)

  const burst = Array.from({ length: 40 }, (_, index) => REACTIONS[index % REACTIONS.length])
  const start = performance.now()
  const writeCount = writes
  const scores = []
  const finalScore = receive(video.client, message => {
    if (message.state?.nowPlayingEntryId !== entryId) return false
    while (scores.length < message.state.recentReactions.length) scores.push(performance.now() - start)
    return message.state.recentReactions.length === burst.length
  })
  const replies = await Promise.all(burst.map(({ key }, index) => act({ ...reaction, emoji: key }, `phone-${index}`)))
  assert.ok(replies.every(reply => reply.ok))
  for (const reply of await Promise.all(replies.map(reply => reply.json()))) {
    assert.equal(reply.state.reactionBurst.charge, 1)
    assert.equal(reply.state.reactionBursts, undefined)
  }
  const result = await finalScore
  const weights = new Map(REACTIONS.map(({ key, weight }) => [key, weight]))
  const expectedScore = result.state.recentReactions.reduce((score, event) => Math.max(0, score + weights.get(event.emoji)), 0)
  assert.equal(result.state.score, expectedScore)
  assert.equal(result.state.recentReactions.length, 40)
  assert.equal(result.state.reactionBurst, undefined)
  assert.equal(result.state.reactionBursts, undefined)
  assert.equal(new Set(result.state.recentReactions.map(event => event.id)).size, 40)
  assert.deepEqual(result.state.recentReactions.map(event => event.emoji).sort(), burst.map(({ key }) => key).sort())
  assert.ok(writes - writeCount < 10, 'a burst should not require one write per reaction')
  context.diagnostic(`Local relay p95: ${Math.round(scores[37])} ms (${writes - writeCount} writes for 40 taps; simulated storage)`)

  const extra = await Promise.all(Array.from({ length: 10 }, (_, index) =>
    act({ ...reaction, emoji: 'neutral', deviceId: `other-${index}` }, 'burst-phone')))
  assert.equal(extra.filter(reply => reply.status === 200).length, 8)
  assert.equal(extra.filter(reply => reply.status === 429).length, 2)
  const rejected = await extra.find(reply => reply.status === 429).json()
  assert.equal(rejected.error, 'reaction_cooldown')
  assert.equal(rejected.state.score, expectedScore)
  assert.equal(rejected.state.recentReactions.length, 48)
  await Promise.all(extra.filter(reply => !reply.bodyUsed).map(reply => reply.arrayBuffer()))

  await act({ type: 'playback.stop' })
  assert.equal((await act(reaction)).status, 409)
  const recovered = await connect('phone-reconnected', 'artist')
  assert.equal(recovered.initial.state.leaderboard[0].score, expectedScore)
  assert.equal(recovered.initial.state.leaderboard[0].songTitle, 'Test Artist — Test Song')
  assert.deepEqual(recovered.initial.state.history, [])
  assert.equal(catalogLookups, 2)

  const second = await (await act({ ...enqueue, deviceId: 'phone-2' }, 'phone-2')).json()
  const waitingEntryId = second.state.queue.at(-1).id
  const removal = { type: 'queue.removeOwn', entryId: waitingEntryId, deviceId: 'phone-2' }
  assert.equal((await act(removal, 'phone-1')).status, 409)
  assert.equal((await act(removal, undefined)).status, 409)
  assert.equal((await act(removal, '')).status, 400)
  const updatedQueue = receive(artists[1].client, message => message.state?.queue.every(entry => entry.id !== waitingEntryId))
  assert.equal((await act(removal, 'phone-2')).status, 200)
  assert.equal((await updatedQueue).state.queue.length, 0)
  assert.equal((await act(removal, 'phone-2')).status, 409)

  const queueSongs = await Promise.all(['phone-3', 'phone-4', 'phone-5'].map(async deviceId => {
    const reply = await (await act({ ...enqueue, deviceId }, deviceId)).json()
    return reply.state.queue.find(entry => entry.singerDeviceId === deviceId).id
  }))
  const [first, secondId, third] = queueSongs
  const before = (await readParty(table)).state.queue.map(entry => entry.id)
  const [top, middle, bottom] = before
  const reordered = await (await act({ type: 'queue.reorder', entryId: bottom, targetEntryId: top })).json()
  assert.deepEqual(reordered.state.queue.map(entry => entry.id), [bottom, top, middle])
  await act({ type: 'queue.ready', entryId: first, ready: true })
  const started = await (await act({ type: 'playback.startEntry', entryId: first })).json()
  assert.equal(started.state.nowPlayingEntryId, first)
  assert.equal(started.state.queue.find(entry => entry.id === first).readyToken, undefined)
  assert.equal((await act({ type: 'playback.startEntry', entryId: 'stale' })).status, 409)
  const switched = await (await act({ type: 'playback.startEntry', entryId: secondId })).json()
  assert.equal(switched.state.nowPlayingEntryId, secondId)
  assert.equal(switched.state.queue.some(entry => entry.id === first), false)
  assert.equal(switched.state.history[0].id, first)
  assert.equal(switched.state.history[0].stopped, true)
  assert.equal(switched.state.history[0].singerDeviceId, undefined)
  const oldEnded = await (await act({ type: 'playback.ended', entryId: first })).json()
  assert.equal(oldEnded.state.nowPlayingEntryId, secondId)

  assert.equal(await changeViewer(table, 'stage-lease', false), true)
  const timing = { type: 'progress', entryId: secondId, viewerId: 'stage-lease', position: 11.5, duration: 180 }
  const partyTiming = { ...timing, type: 'party.progress', entryId: 'party-playback' }
  const hostTiming = []
  const publicTiming = []
  const collectTiming = target => bytes => {
    const message = JSON.parse(bytes)
    if (message.type === 'progress' || message.type === 'party.progress') target.push(message)
  }
  host.client.on('message', collectTiming(hostTiming))
  artists[0].client.on('message', collectTiming(publicTiming))
  video.client.on('message', collectTiming(publicTiming))
  artists[0].client.send(JSON.stringify(timing))
  video.client.send(JSON.stringify({ ...timing, viewerId: 'wrong-lease' }))
  await delay(550)
  const beforeTiming = writes
  const expectedTiming = { type: 'progress', entryId: secondId, position: 11.5, duration: 180 }
  const delivered = receive(host.client, message => message.type === 'progress')
  video.client.send(JSON.stringify({ ...timing, entryId: first }))
  video.client.send(JSON.stringify({ ...timing, duration: 0 }))
  video.client.send(JSON.stringify(partyTiming))
  video.client.send(JSON.stringify(timing))
  assert.deepEqual(await delivered, expectedTiming)
  assert.equal(writes, beforeTiming)

  const completed = await (await act({ type: 'playback.ended', entryId: secondId })).json()
  assert.equal(completed.state.isPlaying, false)
  assert.deepEqual(completed.state.queue.map(entry => entry.id), [third])
  assert.deepEqual(completed.state.history.map(entry => [entry.id, entry.stopped]), [[secondId, false], [first, true], [entryId, true]])
  assert.equal((await readParty(table)).state.history[0].id, secondId)
  await expiry
  video.client.send(JSON.stringify(timing))
  const pong = receive(video.client, message => message.type === 'pong')
  video.client.send(JSON.stringify({ type: 'probe' }))
  await pong
  assert.deepEqual(hostTiming, [expectedTiming])
  const beforePartyTiming = writes
  const deliveredPartyTiming = receive(host.client, message => message.type === 'party.progress')
  artists[0].client.send(JSON.stringify(partyTiming))
  video.client.send(JSON.stringify({ ...partyTiming, position: 181 }))
  video.client.send(JSON.stringify(partyTiming))
  const expectedPartyTiming = { ...expectedTiming, type: 'party.progress', entryId: partyTiming.entryId }
  assert.deepEqual(await deliveredPartyTiming, expectedPartyTiming)
  assert.deepEqual(hostTiming, [expectedTiming, expectedPartyTiming])
  assert.equal(writes, beforePartyTiming)
  assert.deepEqual(publicTiming, [])
  assert.ok(performance.now() - presenceStarted >= 5900, 'artists stay listed until two heartbeats are missed')
  assert.equal((await act({ type: 'party.reset' }, 'phone-0')).status, 403)
  const resetOnPhones = artists.slice(0, 2).map(({ client }) => receive(client, message => Boolean(message.state?.eventId)))
  const reset = await (await act({ type: 'party.reset' })).json()
  for (const phone of await Promise.all(resetOnPhones)) {
    assert.equal(phone.state.eventId, reset.state.eventId)
    assert.deepEqual(phone.state.queue, [])
    assert.deepEqual(phone.state.battleFighters, {})
  }
  const persisted = (await readParty(table)).state
  assert.equal(persisted.eventId, reset.state.eventId)
  assert.notEqual(reduce(persisted, { type: 'party.reset' }).eventId, persisted.eventId)
})
