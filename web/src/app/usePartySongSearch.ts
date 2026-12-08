import { useEffect, useState } from 'react'
import { partyEndpoint } from './useGuestPartyStatus'
import type { PartySong } from '../ui/PartySongPopularity'

export type PartySuggestion = PartySong & { proof?: string }
type OnlineBatch = { available: boolean; songs: PartySuggestion[]; continuation?: string }
type OnlineSearch = OnlineBatch & { query: string; lookingForMore?: boolean }
const searchKey = (value: string) => value.normalize('NFKD').replace(/\p{Mark}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()

export function usePartySongSearch(search: string, enabled: boolean, view: 'guest-search' | 'host-search', catalog: PartySong[]) {
  const [online, setOnline] = useState<OnlineSearch>()
  const query = search.trim().replace(/\s+/g, ' ')
  const terms = searchKey(query)
  const searchable = terms.length >= 3 && /^[\p{L}\p{M}\p{N}\p{Zs}.'’&!?,+()\-]+$/u.test(query)
  const onlineResult = online?.query === query ? online : undefined

  useEffect(() => {
    if (!searchable || !enabled) return
    const controller = new AbortController()
    const timer = window.setTimeout(async () => {
      const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(22000)])
      const fetchBatch = async (next?: string): Promise<OnlineBatch> => {
        const params = new URLSearchParams({ view, q: query })
        if (next) params.set('next', next)
        const response = await fetch(`${partyEndpoint}?${params}`, { credentials: 'include', cache: 'no-store', signal })
        if (!response.ok) throw new Error('Search unavailable')
        return response.json()
      }
      let first: OnlineBatch
      try {
        first = await fetchBatch()
      } catch {
        if (!controller.signal.aborted) setOnline({ query, available: false, songs: [] })
        return
      }
      if (controller.signal.aborted) return
      setOnline({ ...first, query, lookingForMore: !!first.continuation })
      if (!first.continuation) return
      const second = await fetchBatch(first.continuation).catch(() => undefined)
      if (!controller.signal.aborted) setOnline({ query, available: first.available || !!second?.available,
        songs: [...first.songs, ...(second?.songs ?? [])] })
    }, 650)
    return () => { controller.abort(); window.clearTimeout(timer) }
  }, [query, searchable, enabled, view])

  const cachedMatches = searchable ? catalog.filter(song => {
    const label = searchKey(`${song.artist} ${song.title}`)
    return terms.split(' ').every(term => label.includes(term))
  }) : []
  const suggestions: PartySuggestion[] = [...cachedMatches, ...(searchable ? onlineResult?.songs ?? [] : [])
    .filter(song => !cachedMatches.some(cached => cached.videoId === song.videoId ||
      searchKey(`${cached.artist} ${cached.title}`) === searchKey(`${song.artist} ${song.title}`)))]
  const status = !searchable
    ? (terms.length >= 3 ? 'Enter a song title or artist, not a link.' : 'Type at least three characters to see songs.')
    : !onlineResult || onlineResult.lookingForMore ? 'Finding more songs…'
    : !onlineResult.available ? 'More results are temporarily unavailable.'
    : suggestions.length === 0 ? 'No matching music videos. Try another title or artist.' : ''
  return { suggestions, status }
}
