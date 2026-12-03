const { TableClient } = require('@azure/data-tables')

const tableName = 'KaraokeCatalog'
const partitionKey = 'karafun'
const videoIdPattern = /^[A-Za-z0-9_-]{11}$/
let client
let cache
let inFlight

function getCatalogTable() {
  if (client) return client
  if (process.env.KARAOKE_TABLE_ENDPOINT) {
    const { ManagedIdentityCredential } = require('@azure/identity')
    client = new TableClient(process.env.KARAOKE_TABLE_ENDPOINT, tableName,
      new ManagedIdentityCredential({ clientId: process.env.AZURE_CLIENT_ID }))
  } else {
    const connection = process.env.KARAOKE_STORAGE_CONNECTION_STRING ||
      process.env.AZURE_STORAGE_CONNECTION_STRING || process.env.AzureWebJobsStorage
    client = TableClient.fromConnectionString(connection, tableName)
  }
  return client
}

function toSong({ rowKey, title, artist }) {
  if (!videoIdPattern.test(rowKey) || typeof title !== 'string' || typeof artist !== 'string' || !title.trim() || !artist.trim()) return undefined
  return { id: rowKey, youtubeId: rowKey, title: title.trim(), artist: artist.trim() }
}

async function findSong(songId, getTable = getCatalogTable) {
  if (typeof songId !== 'string' || !videoIdPattern.test(songId)) return undefined
  try {
    return toSong(await getTable().getEntity(partitionKey, songId))
  } catch (error) {
    if (error.statusCode === 404 && error.code !== 'TableNotFound') return undefined
    throw error
  }
}

async function readCatalogData(getTable = getCatalogTable) {
  const songs = []
  const originals = new Map()
  const queryOptions = { filter: "PartitionKey eq 'karafun'", select: ['RowKey', 'title', 'artist', 'originalYoutubeId'] }
  for await (const entity of getTable().listEntities({ queryOptions })) {
    const song = toSong(entity)
    if (!song) continue
    songs.push(song)
    const { originalYoutubeId } = entity
    if (typeof originalYoutubeId === 'string' && originalYoutubeId !== song.youtubeId && videoIdPattern.test(originalYoutubeId) && !originals.has(originalYoutubeId)) {
      originals.set(originalYoutubeId, { youtubeId: originalYoutubeId, title: song.title, artist: song.artist })
    }
  }
  songs.sort((left, right) => left.artist.localeCompare(right.artist) || left.title.localeCompare(right.title))
  return { songs, originals: [...originals.values()] }
}

async function readCatalog(getTable) {
  return (await readCatalogData(getTable)).songs
}

function getCatalogData() {
  if (cache && cache.expires > Date.now()) return Promise.resolve(cache.data)
  inFlight ??= readCatalogData().then(data => {
    cache = { data, expires: Date.now() + 60_000 }
    return data
  }).finally(() => { inFlight = undefined })
  return inFlight
}

async function catalogVersion(getTable = getCatalogTable) {
  try { return (await getTable().getEntity('meta', 'revision')).version || '' }
  catch (error) { if (error?.statusCode === 404) return ''; throw error }
}

async function addCatalogSong(videoId, title, artist, getTable = getCatalogTable) {
  const table = getTable()
  await table.createEntity({ partitionKey, rowKey: videoId, title, artist })
  const version = require('node:crypto').randomUUID()
  await table.upsertEntity({ partitionKey: 'meta', rowKey: 'revision', version }, 'Replace')
  cache = undefined
  return version
}

async function getCatalog() { return (await getCatalogData()).songs }
async function getOriginalRecordings() { return (await getCatalogData()).originals }

module.exports = { findSong, getCatalog, getOriginalRecordings, readCatalog, readCatalogData, catalogVersion, addCatalogSong }
