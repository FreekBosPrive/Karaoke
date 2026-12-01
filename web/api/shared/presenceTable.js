const { TableClient } = require('@azure/data-tables')

const TABLE_NAME = process.env.KARAOKE_PRESENCE_TABLE || 'karaokepresence'
const CONNECTION_STRING =
  process.env.KARAOKE_STORAGE_CONNECTION_STRING ||
  process.env.AZURE_STORAGE_CONNECTION_STRING ||
  process.env.AzureWebJobsStorage

let clientPromise

async function createClient() {
  if (process.env.KARAOKE_TABLE_ENDPOINT) {
    const { ManagedIdentityCredential } = require('@azure/identity')
    return new TableClient(process.env.KARAOKE_TABLE_ENDPOINT, TABLE_NAME,
      new ManagedIdentityCredential({ clientId: process.env.AZURE_CLIENT_ID }))
  }
  if (!CONNECTION_STRING) {
    const err = new Error(
      'Storage connection string not configured. Set KARAOKE_STORAGE_CONNECTION_STRING or AzureWebJobsStorage.'
    )
    err.code = 'storage_not_configured'
    throw err
  }

  const client = TableClient.fromConnectionString(CONNECTION_STRING, TABLE_NAME)

  try {
    await client.createTable()
  } catch (e) {
    // 409 = already exists
    if (e && (e.statusCode === 409 || e.code === 'TableAlreadyExists')) return client
    throw e
  }

  return client
}

async function getPresenceTable() {
  if (!clientPromise) {
    clientPromise = createClient().catch(error => {
      clientPromise = undefined
      throw error
    })
  }
  return clientPromise
}

module.exports = { getPresenceTable, TABLE_NAME }
