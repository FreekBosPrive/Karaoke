const { TableClient } = require('../../web/api/node_modules/@azure/data-tables')
const { AzureCliCredential } = require('../../web/api/node_modules/@azure/identity')

const apiKey = process.env.YOUTUBE_API_KEY
const storage = process.env.KARAOKE_TABLE_ENDPOINT || 'https://stkaraokeweufreek.table.core.windows.net'
const connection = process.env.KARAOKE_STORAGE_CONNECTION_STRING

async function youtube(resource, params) {
  const url = new URL(resource, 'https://www.googleapis.com/youtube/v3/')
  url.search = new URLSearchParams({ ...params, key: apiKey })
  const response = await fetch(url, { signal: AbortSignal.timeout(20_000) })
  if (!response.ok) throw new Error(`YouTube ${resource} returned HTTP ${response.status}`)
  return response.json()
}

async function main() {
  if (!apiKey) throw new Error('Set YOUTUBE_API_KEY before importing the KaraFun uploads playlist.')
  const channel = await youtube('channels', { forHandle: '@karafun', part: 'contentDetails' })
  const uploads = channel.items?.[0]?.contentDetails?.relatedPlaylists?.uploads
  if (!uploads) throw new Error('KaraFun uploads playlist not found.')

  const rows = new Map()
  let pageToken
  do {
    const page = await youtube('playlistItems', {
      playlistId: uploads, part: 'contentDetails', maxResults: '50', ...(pageToken && { pageToken }),
    })
    const ids = page.items.map(item => item.contentDetails.videoId).filter(Boolean)
    if (ids.length) {
      const videos = await youtube('videos', { id: ids.join(','), part: 'snippet,status' })
      for (const video of videos.items) {
        if (video.status.privacyStatus !== 'public' || !video.status.embeddable || video.snippet.channelId !== channel.items[0].id) continue
        const track = video.snippet.title.match(/^(.+) - (.+) \| Karaoke Version \| KaraFun\s*$/i)
        if (!track) continue
        rows.set(video.id, { partitionKey: 'karafun', rowKey: video.id, title: track[1].trim(), artist: track[2].trim() })
      }
    }
    pageToken = page.nextPageToken
  } while (pageToken)

  if (!rows.size) throw new Error('No matching embeddable KaraFun tracks found; the table was not changed.')
  const table = connection
    ? TableClient.fromConnectionString(connection, 'KaraokeCatalog')
    : new TableClient(storage, 'KaraokeCatalog', new AzureCliCredential())
  const songs = Array.from(rows.values())
  for (let offset = 0; offset < songs.length; offset += 100) {
    await table.submitTransaction(songs.slice(offset, offset + 100).map(song => ['upsert', song, 'Replace']))
  }
  console.log(`Imported ${songs.length} KaraFun tracks into KaraokeCatalog.`)
}

if (require.main === module) main().catch(error => { console.error(error.message); process.exitCode = 1 })
