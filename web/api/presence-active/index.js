const { getPresenceTable } = require('../shared/presenceTable')

const HOST_EMAIL = (process.env.KARAOKE_HOST_EMAIL || 'freek@freekbos.de').toLowerCase()

function parseClientPrincipal(req) {
  const encoded = req.headers['x-ms-client-principal']
  if (!encoded) return null

  try {
    const json = Buffer.from(encoded, 'base64').toString('utf8')
    return JSON.parse(json)
  } catch {
    return null
  }
}

module.exports = async function (context, req) {
  try {
    // Even though the host UI is SWA-protected, guard this endpoint too.
    const principal = parseClientPrincipal(req)
    const userEmail = (principal?.userDetails ?? '').toString().toLowerCase()

    if (!userEmail) {
      context.res = { status: 401, jsonBody: { error: 'auth_required' } }
      return
    }

    if (userEmail !== HOST_EMAIL) {
      context.res = { status: 403, jsonBody: { error: 'forbidden' } }
      return
    }

    const clamp = (n, min, max) => Math.min(Math.max(n, min), max)

    const sinceSecondsRaw = Number(req.query.sinceSeconds ?? 12)
    const sinceSeconds = Number.isFinite(sinceSecondsRaw) ? clamp(sinceSecondsRaw, 3, 60) : 12

    const now = Date.now()
    const cutoff = new Date(now - sinceSeconds * 1000).toISOString()

    const table = await getPresenceTable()

    const filter = `PartitionKey eq 'presence' and Timestamp ge datetime'${cutoff}'`
    const people = []

    for await (const e of table.listEntities({ queryOptions: { filter } })) {
      const lastSeenEpoch = Number(e.lastSeenEpoch ?? 0)
      const secondsAgo = Math.max(0, Math.round((now - lastSeenEpoch) / 1000))
      people.push({
        deviceId: e.rowKey,
        displayName: (e.displayName ?? '').toString(),
        page: (e.page ?? '').toString(),
        lastSeenEpoch,
        lastSeenIso: (e.lastSeenIso ?? '').toString(),
        secondsAgo,
      })
    }

    people.sort((a, b) => (a.displayName || a.deviceId).localeCompare(b.displayName || b.deviceId))

    context.res = {
      status: 200,
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        now,
        sinceSeconds,
        count: people.length,
        people,
      }),
    }
  } catch (e) {
    context.log.error(e)
    context.res = { status: 500, jsonBody: { error: 'presence_query_failed' } }
  }
}
