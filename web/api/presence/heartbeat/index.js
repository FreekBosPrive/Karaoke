const { getPresenceTable } = require('../../shared/presenceTable')

module.exports = async function (context, req) {
  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body
    const deviceId = (body?.deviceId ?? '').toString().trim()
    const displayName = (body?.displayName ?? '').toString().trim()

    if (!deviceId) {
      context.res = { status: 400, jsonBody: { error: 'deviceId_required' } }
      return
    }

    const table = await getPresenceTable()
    const now = Date.now()

    const entity = {
      partitionKey: 'presence',
      rowKey: deviceId,
      displayName: displayName.slice(0, 80),
      page: 'artist',
      userAgent: (req.headers['user-agent'] ?? '').toString().slice(0, 180),
      lastSeenEpoch: now,
      lastSeenIso: new Date(now).toISOString(),
    }

    await table.upsertEntity(entity, 'Merge')

    context.res = { status: 204 }
  } catch (e) {
    context.log.error(e)
    context.res = { status: 500, jsonBody: { error: 'heartbeat_failed' } }
  }
}
