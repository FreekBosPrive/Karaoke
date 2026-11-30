const { gzipSync, gunzipSync } = require('node:zlib')
const { createDefaultState, reduce } = require('../generated/party.cjs')

const partitionKey = 'party'

async function getRow(table, rowKey) {
  try {
    return await table.getEntity(partitionKey, rowKey)
  } catch (error) {
    if (error.statusCode !== 404) throw error
    return null
  }
}

function fromRow(row) {
  const defaults = createDefaultState()
  if (!row) return { state: defaults, revision: 0 }
  const chunks = Array.from({ length: row.chunkCount }, (_, index) => row[`data${index}`])
  const data = JSON.parse(gunzipSync(Buffer.from(chunks.join(''), 'base64')).toString('utf8'))
  return { state: { ...defaults, ...data }, revision: row.revision }
}

async function readParty(table) {
  return fromRow(await getRow(table, 'state'))
}

async function writeRow(table, row, entity) {
  try {
    if (row) await table.updateEntity(entity, 'Replace', { etag: row.etag })
    else await table.createEntity(entity)
    return true
  } catch (error) {
    if (![409, 412].includes(error.statusCode)) throw error
    return false
  }
}

async function changeParty(table, action) {
  for (let attempt = 0; attempt < 8; attempt++) {
    const row = await getRow(table, 'state')
    const current = fromRow(row)
    const state = reduce(current.state, action)
    if (state === current.state) return current

    const { catalog: _catalog, ...data } = state
    const chunks = gzipSync(JSON.stringify(data)).toString('base64').match(/.{1,24000}/g)
    const revision = current.revision + 1
    const entity = { partitionKey, rowKey: 'state', revision, chunkCount: chunks.length }
    chunks.forEach((chunk, index) => { entity[`data${index}`] = chunk })
    if (await writeRow(table, row, entity)) return { state, revision }
    await new Promise(resolve => setTimeout(resolve, 10 + Math.random() * 20 * (attempt + 1)))
  }
  return null
}

async function changeViewer(table, viewerId, release) {
  for (let attempt = 0; attempt < 4; attempt++) {
    const row = await getRow(table, 'viewer')
    const now = Date.now()
    if (release && row?.viewerId !== viewerId) return true
    if (row?.viewerId !== viewerId && Number(row?.expiresAt) > now) return false
    const entity = { partitionKey, rowKey: 'viewer', viewerId, expiresAt: String(release ? 0 : now + 30_000) }
    if (await writeRow(table, row, entity)) return true
  }
  return false
}

async function isViewer(table, viewerId) {
  const row = await getRow(table, 'viewer')
  return row?.viewerId === viewerId && Number(row.expiresAt) > Date.now()
}

module.exports = { readParty, changeParty, changeViewer, isViewer }
