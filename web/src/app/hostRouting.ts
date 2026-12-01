export const HOSTNAMES = {
  artist: 'karaoke.freekbos.de',
  host: 'host.karaoke.freekbos.de',
} as const

export function routeForHostname(hostname: string): string {
  const clean = hostname.split(':')[0].toLowerCase()

  if (clean === HOSTNAMES.host) return '/host'
  if (clean === HOSTNAMES.artist) return '/artist'

  // Local/dev defaults.
  return '/artist'
}
