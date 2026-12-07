'use strict'

const { TableClient } = require('@azure/data-tables')
const { createPartyMusicState, normalizePartyMusicState, scheduledPartyMusic } = require('./partyMusicState')

const TABLE_NAME = process.env.KARAOKE_PARTY_MUSIC_TABLE || 'karaokepartymusic'
const PARTITION_KEY = 'party-music'
const ROW_KEY = 'state'
let clientPromise
let songsClientPromise

function connectionString() {
  return process.env.KARAOKE_STORAGE_CONNECTION_STRING ||
    process.env.AZURE_STORAGE_CONNECTION_STRING ||
    process.env.AzureWebJobsStorage
}

async function createClient(tableName = TABLE_NAME, create = true) {
  let client
  if (process.env.KARAOKE_TABLE_ENDPOINT) {
    const { ManagedIdentityCredential } = require('@azure/identity')
    client = new TableClient(process.env.KARAOKE_TABLE_ENDPOINT, tableName,
      new ManagedIdentityCredential({ clientId: process.env.AZURE_CLIENT_ID }))
  } else {
    const value = connectionString()
    if (!value) {
      const error = new Error('Party music storage connection string not configured')
      error.code = 'storage_not_configured'
      throw error
    }
    client = TableClient.fromConnectionString(value, tableName)
    if (!create) return client
    try {
      await client.createTable()
    } catch (error) {
      if (error?.statusCode !== 409 && error?.code !== 'TableAlreadyExists') throw error
    }
  }
  return client
}

function getSongsTable() {
  songsClientPromise ??= createClient('KaraokePartySongs', false).catch(error => {
    songsClientPromise = undefined
    throw error
  })
  return songsClientPromise
}

function toPartySong(row) {
  if (typeof row.rowKey !== 'string' || !/^[a-zA-Z0-9_-]{11}$/.test(row.rowKey) || row.videoId !== row.rowKey ||
      typeof row.title !== 'string' || !row.title.trim() || typeof row.artist !== 'string' || !row.artist.trim()) return null
  const song = { videoId: row.rowKey, title: row.title.trim(), artist: row.artist.trim() }
  const listeners = row.listenBrainzListenerCount
  if ((typeof listeners === 'bigint' || Number.isSafeInteger(listeners)) && listeners >= 0) {
    song.popularityStars = 1 + [10, 100, 1_000, 10_000].filter(threshold => listeners >= threshold).length
  }
  return song
}

async function findPartySong(playlistId, videoId) {
  if (playlistId !== 'seventies' || typeof videoId !== 'string' || !/^[a-zA-Z0-9_-]{11}$/.test(videoId)) return null
  try {
    return toPartySong(await (await getSongsTable()).getEntity(playlistId, videoId))
  } catch (error) {
    if (error?.statusCode === 404 && error.code !== 'TableNotFound') return null
    throw error
  }
}

async function readPartySongs(playlistId, getTable = getSongsTable) {
  if (playlistId !== 'seventies') return []
  const table = await getTable()
  const songs = []
  for await (const row of table.listEntities({ queryOptions: { filter: "PartitionKey eq 'seventies'", select: ['RowKey', 'title', 'artist', 'videoId', 'listenBrainzListenerCount'] } })) {
    const song = toPartySong(row)
    if (song) songs.push(song)
  }
  return songs.sort((left, right) => left.artist.localeCompare(right.artist) || left.title.localeCompare(right.title))
}

async function partySongsVersion(getTable = getSongsTable) {
  try { return (await (await getTable()).getEntity('meta', 'revision')).version || '' }
  catch (error) { if (error?.statusCode === 404) return ''; throw error }
}

async function addPartySong(videoId, title, artist, getTable = getSongsTable) {
  const table = await getTable()
  await table.createEntity({ partitionKey: 'seventies', rowKey: videoId, videoId, title, artist })
  const version = require('node:crypto').randomUUID()
  await table.upsertEntity({ partitionKey: 'meta', rowKey: 'revision', version }, 'Replace')
  return version
}

function getPartyMusicTable() {
  if (!clientPromise) clientPromise = createClient().catch(error => {
    clientPromise = undefined
    throw error
  })
  return clientPromise
}

async function readPartyMusic(table) {
  try {
    const row = await table.getEntity(PARTITION_KEY, ROW_KEY)
    return {
      state: scheduledPartyMusic(normalizePartyMusicState(JSON.parse(row.payload))),
      revision: Number(row.revision) || 0,
      etag: row.etag,
    }
  } catch (error) {
    if (error?.statusCode !== 404) throw error
    return { state: createPartyMusicState(), revision: 0, etag: null }
  }
}

async function changePartyMusic(table, transition) {
  for (let attempt = 0; attempt < 8; attempt++) {
    const current = await readPartyMusic(table)
    const next = scheduledPartyMusic(transition(current.state))
    if (next === current.state) return { ...current, changed: false }
    const entity = {
      partitionKey: PARTITION_KEY,
      rowKey: ROW_KEY,
      revision: current.revision + 1,
      payload: JSON.stringify(next),
    }
    try {
      if (current.etag) await table.updateEntity(entity, 'Replace', { etag: current.etag })
      else await table.createEntity(entity)
      return { state: next, revision: entity.revision, changed: true }
    } catch (error) {
      if (error?.statusCode !== 409 && error?.statusCode !== 412) throw error
    }
  }
  return null
}

module.exports = { TABLE_NAME, getPartyMusicTable, readPartyMusic, changePartyMusic, readPartySongs, findPartySong, partySongsVersion, addPartySong }
