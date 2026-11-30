export const HOSTNAMES = {
  artist: 'karaoke.freekbos.de',
  host: 'host.karaoke.freekbos.de',
  video: 'video.karaoke.freekbos.de',
} as const

export function routeForHostname(hostname: string): string {
  const clean = hostname.split(':')[0].toLowerCase()

  if (clean === HOSTNAMES.host) return '/host'
  if (clean === HOSTNAMES.video) return '/video'
  if (clean === HOSTNAMES.artist) return '/artist'

  // Local/dev defaults.
  return '/artist'
}
