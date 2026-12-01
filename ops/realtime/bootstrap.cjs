const { execFileSync } = require('node:child_process')
const { mkdtempSync, writeFileSync } = require('node:fs')
const { tmpdir } = require('node:os')
const { join } = require('node:path')
const { setTimeout: delay } = require('node:timers/promises')

async function download() {
  const identity = new URL(process.env.IDENTITY_ENDPOINT)
  identity.search = new URLSearchParams({
    'api-version': '2019-08-01',
    resource: 'https://storage.azure.com/',
    client_id: process.env.AZURE_CLIENT_ID,
  })
  const token = await fetch(identity, {
    headers: { 'X-IDENTITY-HEADER': process.env.IDENTITY_HEADER },
    signal: AbortSignal.timeout(10_000),
  })
  if (!token.ok) throw new Error('Artifact identity returned ' + token.status)
  const { access_token } = await token.json()
  const response = await fetch(process.env.KARAOKE_ARTIFACT_URL, {
    headers: { authorization: 'Bearer ' + access_token, 'x-ms-version': '2022-11-02' },
    signal: AbortSignal.timeout(15_000),
    redirect: 'error',
  })
  if (!response.ok) throw new Error('Artifact download returned ' + response.status)
  return Buffer.from(await response.arrayBuffer())
}

async function start() {
  let archive
  for (let attempt = 0; attempt < 4; attempt++) {
    try { archive = await download(); break } catch (error) {
      if (attempt === 3) throw error
      await delay(500 * 2 ** attempt)
    }
  }
  const directory = mkdtempSync(join(tmpdir(), 'karaoke-'))
  const file = join(directory, 'release.tgz')
  writeFileSync(file, archive)
  execFileSync('tar', ['-xzf', file, '-C', directory])
  const { createRelay } = require(join(directory, 'shared/relay.js'))
  const { server } = createRelay({ secret: process.env.KARAOKE_REALTIME_SECRET, origin: process.env.KARAOKE_WEB_ORIGIN })
  server.listen(8080, '0.0.0.0')
}

start().catch(error => { console.error(error.message); process.exitCode = 1 })
