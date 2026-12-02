'use strict'

const { TableClient } = require('@azure/data-tables')
const { createPartyMusicState, normalizePartyMusicState } = require('./partyMusicState')

const TABLE_NAME = process.env.KARAOKE_PARTY_MUSIC_TABLE || 'karaokepartymusic'
const PARTITION_KEY = 'party-music'
const ROW_KEY = 'state'
let clientPromise

function connectionString() {
  return process.env.KARAOKE_STORAGE_CONNECTION_STRING ||
    process.env.AZURE_STORAGE_CONNECTION_STRING ||
    process.env.AzureWebJobsStorage
}

async function createClient() {
  let client
  if (process.env.KARAOKE_TABLE_ENDPOINT) {
    const { ManagedIdentityCredential } = require('@azure/identity')
    client = new TableClient(process.env.KARAOKE_TABLE_ENDPOINT, TABLE_NAME,
      new ManagedIdentityCredential({ clientId: process.env.AZURE_CLIENT_ID }))
  } else {
    const value = connectionString()
    if (!value) {
      const error = new Error('Party music storage connection string not configured')
      error.code = 'storage_not_configured'
      throw error
    }
    client = TableClient.fromConnectionString(value, TABLE_NAME)
    try {
      await client.createTable()
    } catch (error) {
      if (error?.statusCode !== 409 && error?.code !== 'TableAlreadyExists') throw error
    }
  }
  return client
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
      state: normalizePartyMusicState(JSON.parse(row.payload)),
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
    const next = transition(current.state)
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

module.exports = { TABLE_NAME, getPartyMusicTable, readPartyMusic, changePartyMusic }
