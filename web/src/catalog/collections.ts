import type { Song } from '../state/types'
import playlistSongs from './playlistSongs.json'

export const COLLECTIONS = [
  { id: 'classics', label: 'Karaoke Classics' },
  { id: 'top', label: 'Top Picks' },
  { id: 'duets', label: 'Duets' },
  { id: 'disney', label: 'Disney' },
  { id: 'retro', label: '’70s Hits' },
  { id: 'christmas', label: 'Christmas Songs' },
  { id: 'newyear', label: 'New Year’s Eve' },
] as const

export type CollectionId = typeof COLLECTIONS[number]['id']

export function featuredCollection(themeId: string): CollectionId | undefined {
  if (themeId === 'retro70s') return 'retro'
  if (themeId === 'gauss-fusion-christmas') return 'christmas'
  if (themeId === 'new-year' || themeId === 'newyear') return 'newyear'
}

export function collectionSongs(byId: ReadonlyMap<string, Song>, collection: CollectionId) {
  return playlistSongs[collection].flatMap(id => {
    const song = byId.get(id)
    return song ? [song] : []
  })
}

export function pickSongs(songs: readonly Song[], previous: readonly string[]) {
  const remaining = songs.filter(song => !previous.includes(song.id))
  const pool = remaining.length >= 5 ? remaining : [...songs]
  const picks: string[] = []
  while (picks.length < 5 && pool.length) {
    const position = Math.floor(Math.random() * pool.length)
    picks.push(pool[position].id)
    pool[position] = pool[pool.length - 1]
    pool.pop()
  }
  return picks
}
