import type { Song } from '../state/types'

export function normalizeSearch(text: string) {
  return text.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '')
    .replace(/[’']/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
}

export function indexSongs(songs: readonly Song[]) {
  return songs.map(song => {
    const title = normalizeSearch(song.title)
    const artist = normalizeSearch(song.artist)
    return { song, title, artist, words: `${title} ${artist}`.split(' ') }
  })
}

function oneTypo(word: string, query: string) {
  if (Math.abs(word.length - query.length) > 1) return false
  let index = 0
  while (index < word.length && word[index] === query[index]) index++
  if (word.length > query.length) return word.slice(index + 1) === query.slice(index)
  if (query.length > word.length) return word.slice(index) === query.slice(index + 1)
  return word.slice(index + 1) === query.slice(index + 1) ||
    (word[index] === query[index + 1] && word[index + 1] === query[index] && word.slice(index + 2) === query.slice(index + 2))
}

export function findSongs(index: ReturnType<typeof indexSongs>, phrase: string) {
  const query = normalizeSearch(phrase)
  if (!query) return []
  const terms = [...new Set(query.split(' '))].map(term => ({ term, scores: new Map<string, number>() }))
  const matches: { song: Song; rank: number }[] = []
  for (const { song, title, artist, words } of index) {
    let rank = 0
    for (const { term, scores } of terms) {
      let best = 0
      for (const word of words) {
        let score = scores.get(word)
        if (score === undefined) {
          score = word === term ? 4 : word.startsWith(term) ? 3 : word.includes(term) ? 2 : term.length >= 4 && oneTypo(word, term) ? 1 : 0
          scores.set(word, score)
        }
        if (score > best) best = score
        if (best === 4) break
      }
      if (!best) { rank = 0; break }
      rank += best
    }
    if (rank) {
      if (title === query || artist === query) rank += 8
      else if (title.startsWith(`${query} `) || artist.startsWith(`${query} `)) rank += 4
      matches.push({ song, rank })
    }
  }
  return matches.sort((left, right) => right.rank - left.rank).map(({ song }) => song)
}
