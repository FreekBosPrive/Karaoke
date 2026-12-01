const { randomUUID } = require('node:crypto')
const { setTimeout: delay } = require('node:timers/promises')
const { WebSocket } = require('../../web/api/node_modules/ws')

const origin = 'https://karaoke.freekbos.de'

async function check() {
  const response = await fetch(origin + '/api/party?realtime=1&role=video', {
    headers: { 'x-karaoke-device': randomUUID() }, signal: AbortSignal.timeout(10_000), redirect: 'error',
  })
  if (!response.ok) throw new Error('Production ticket returned ' + response.status)
  const { enabled, url, ticket } = await response.json()
  if (!enabled || !url?.startsWith('wss://') || !ticket) throw new Error('Production realtime settings not active')
  await new Promise((resolve, reject) => {
    const socket = new WebSocket(url, { origin, handshakeTimeout: 45_000 })
    const timeout = setTimeout(() => { reject(new Error('Production snapshot timed out')); socket.terminate() }, 50_000)
    socket.once('open', () => socket.send(JSON.stringify({ type: 'auth', ticket })))
    socket.once('error', reject)
    socket.once('close', () => { clearTimeout(timeout); reject(new Error('Production WebSocket closed without a snapshot')) })
    socket.on('message', bytes => {
      const message = JSON.parse(bytes.toString())
      if (message.type !== 'state') return
      resolve()
      socket.close()
    })
  })
}

async function main() {
  for (let attempt = 0; attempt < 8; attempt++) {
    try { await check(); console.log('Production ticket, WebSocket and state snapshot OK'); return } catch (error) {
      if (attempt === 7) throw error
      await delay(8000)
    }
  }
}

main().catch(error => { console.error(error.message); process.exitCode = 1 })
