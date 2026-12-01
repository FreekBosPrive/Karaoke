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

async function readCatalog(getTable = getCatalogTable) {
  const songs = []
  const queryOptions = { filter: "PartitionKey eq 'karafun'", select: ['RowKey', 'title', 'artist'] }
  for await (const entity of getTable().listEntities({ queryOptions })) {
    const song = toSong(entity)
    if (song) songs.push(song)
  }
  return songs.sort((left, right) => left.artist.localeCompare(right.artist) || left.title.localeCompare(right.title))
}

function getCatalog() {
  if (cache && cache.expires > Date.now()) return Promise.resolve(cache.songs)
  inFlight ??= readCatalog().then(songs => {
    cache = { songs, expires: Date.now() + 60_000 }
    return songs
  }).finally(() => { inFlight = undefined })
  return inFlight
}

module.exports = { findSong, getCatalog, readCatalog }
