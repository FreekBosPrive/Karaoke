const { gzipSync, gunzipSync } = require('node:zlib')
const { createDefaultState, normalizeScores, reduce } = require('../generated/party.cjs')
const { findSong } = require('./catalogTable')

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
  return { state: normalizeScores({ ...defaults, ...data }), revision: row.revision }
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
  return changePartyBatch(table, [action])
}

async function changePartyBatch(table, actions, lookupSong = findSong) {
  const songs = actions.some(action => action.type === 'queue.enqueue')
    ? await Promise.all(actions.map(action => action.type === 'queue.enqueue' ? lookupSong(action.songId) : undefined))
    : []
  for (let attempt = 0; attempt < 8; attempt++) {
    const row = await getRow(table, 'state')
    const current = fromRow(row)
    let state = current.state
    const accepted = actions.map((action, index) => {
      const next = reduce(state, action, songs[index])
      const changed = next !== state
      state = next
      return changed
    })
    if (!accepted.some(Boolean)) return { ...current, accepted }

    const { catalog: _catalog, ...data } = state
    const chunks = gzipSync(JSON.stringify(data)).toString('base64').match(/.{1,24000}/g)
    const revision = current.revision + 1
    const entity = { partitionKey, rowKey: 'state', revision, chunkCount: chunks.length }
    chunks.forEach((chunk, index) => { entity[`data${index}`] = chunk })
    if (await writeRow(table, row, entity)) return { state, revision, accepted }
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

async function hasViewer(table) {
  const row = await getRow(table, 'viewer')
  return Number(row?.expiresAt) > Date.now()
}

module.exports = { readParty, changeParty, changePartyBatch, changeViewer, isViewer, hasViewer }
