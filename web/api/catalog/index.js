const { getCatalog } = require('../shared/catalogTable')

module.exports = async function (context) {
  try {
    context.res = {
      status: 200,
      headers: { 'content-type': 'application/json', 'cache-control': 'public, max-age=60' },
      body: JSON.stringify({ songs: await getCatalog() }),
    }
  } catch (error) {
    context.log.error(error.message)
    context.res = {
      status: 503,
      headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
      body: JSON.stringify({ error: 'catalog_unavailable' }),
    }
  }
}
