import { memo, useEffect, useMemo, useRef, useState } from 'react'
import { loadCatalog } from '../state/store'
import type { Song } from '../state/types'
import { COLLECTIONS, collectionSongs, featuredCollection, pickSongs } from './collections'
import type { CollectionId } from './collections'
import { findSongs, indexSongs, normalizeSearch } from './songSearch'

const BATCH_SIZE = 40
const PRELOAD_DISTANCE = 240
const chip = 'min-h-11 rounded-xl border px-3 py-2 text-sm font-semibold'
const chipOn = `${chip} border-transparent bg-[var(--accent-a)] text-black`
const chipOff = `${chip} border-white/15 bg-black/30 text-white/85 hover:bg-white/10`
type Selection = CollectionId | 'all' | 'surprise'

type Props = {
  songs: Song[]
  themeId?: string
  onQueue: (songId: string) => void
  queued?: ReadonlySet<string>
  queueLabel?: string
  queueDisabled?: boolean
  queueError?: string
  children?: React.ReactNode
}

export const SongCatalog = memo(function SongCatalog({ songs, themeId, onQueue, queued, queueLabel, queueDisabled, queueError, children }: Props) {
  const [search, setSearch] = useState('')
  const [selection, setSelection] = useState<Selection | null>(null)
  const [picks, setPicks] = useState<string[]>([])
  const [request, setRequest] = useState(0)
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>(songs.length ? 'ready' : 'loading')
  useEffect(() => {
    let active = true
    void loadCatalog().then(() => { if (active) setStatus('ready') }, () => { if (active) setStatus('error') })
    return () => { active = false }
  }, [request])

  const searchIndex = useMemo(() => indexSongs(songs), [songs])
  const byId = useMemo(() => new Map(songs.map(song => [song.id, song])), [songs])
  const featured = themeId ? featuredCollection(themeId) : undefined
  const options = featured ? [...COLLECTIONS.filter(item => item.id === featured), ...COLLECTIONS.filter(item => item.id !== featured)] : COLLECTIONS
  const query = normalizeSearch(search)
  const selected = selection ?? featured ?? 'classics'
  const visible = useMemo(() => {
    if (query) return findSongs(searchIndex, query)
    if (themeId === undefined) return []
    if (selected === 'all') return songs
    if (selected === 'surprise') return picks.flatMap(id => {
      const song = byId.get(id)
      return song ? [song] : []
    })
    return collectionSongs(byId, selected)
  }, [byId, picks, query, searchIndex, selected, songs, themeId])

  function choose(next: Selection) {
    setSearch('')
    setSelection(next)
    if (next !== 'surprise') return
    const recommended = collectionSongs(byId, featured ?? 'classics')
    setPicks(previous => pickSongs(recommended.length ? recommended : songs, previous))
  }

  return (
    <div id="songs" className="min-w-0 scroll-mt-32 rounded-2xl border border-white/10 bg-white/5 p-3 sm:p-5 md:scroll-mt-20">
      <h2 className="text-xs uppercase tracking-widest text-white/65">Song catalog</h2>
      <input
        aria-label="Search songs by title or artist"
        className="mt-3 min-h-11 w-full rounded-xl border border-white/15 bg-black/30 px-3 py-2 text-base"
        type="search"
        placeholder="Search title or artist…"
        autoComplete="off"
        value={search}
        onChange={event => setSearch(event.target.value)}
      />
      {children}
      {themeId !== undefined && (
        <div className="mt-3 flex flex-wrap gap-2" aria-label="Song collections" role="group">
          <button type="button" className={!query && selected === 'all' ? chipOn : chipOff} aria-pressed={!query && selected === 'all'} onClick={() => choose('all')}>
            All Songs{songs.length ? ` · ${songs.length.toLocaleString()}` : ''}
          </button>
          <button type="button" className={!query && selected === 'surprise' ? chipOn : chipOff} aria-pressed={!query && selected === 'surprise'} disabled={!songs.length} onClick={() => choose('surprise')}>
            {!query && selected === 'surprise' ? 'Shuffle again' : 'Surprise me'}
          </button>
          {options.map(({ id, label }) => (
            <button type="button" key={id} className={!query && selected === id ? chipOn : chipOff} aria-pressed={!query && selected === id} onClick={() => choose(id)}>{label}</button>
          ))}
        </div>
      )}
      {queueError && <p role="alert" className="mt-2 text-sm text-rose-300">{queueError}</p>}
      {status === 'loading' && !songs.length && <p className="mt-3" role="status">Loading songs…</p>}
      {status === 'error' && <button type="button" className="mt-3 min-h-11 text-sm underline" onClick={() => { setStatus('loading'); setRequest(attempt => attempt + 1) }}>Couldn’t load songs. Try again</button>}
      {status === 'ready' && !visible.length && (
        <p className="mt-3 text-sm text-white/65" role="status">{query ? 'No matching songs.' : themeId === undefined ? 'Enter a song title or artist to search.' : 'No songs in this collection.'}</p>
      )}
      {visible.length > 0 && (
        <SongResults key={query ? `search:${query}` : selected} songs={visible} onQueue={onQueue} queueLabel={queueLabel} queueDisabled={queueDisabled} queued={queued} />
      )}
    </div>
  )
})

function SongResults({ songs, onQueue, queueLabel = 'Queue', queueDisabled, queued }: Pick<Props, 'songs' | 'onQueue' | 'queueLabel' | 'queueDisabled' | 'queued'>) {
  const [limit, setLimit] = useState(BATCH_SIZE)
  const sentinel = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const target = sentinel.current
    if (!target || limit >= songs.length) return
    let active = true
    const advance = () => { if (active) setLimit(current => current === limit ? current + BATCH_SIZE : current) }
    if (typeof IntersectionObserver !== 'undefined') {
      const observer = new IntersectionObserver(entries => {
        if (entries.some(entry => entry.isIntersecting)) advance()
      }, { rootMargin: `0px 0px ${PRELOAD_DISTANCE}px 0px` })
      observer.observe(target)
      return () => { active = false; observer.disconnect() }
    }
    function check() {
      const bounds = target?.getBoundingClientRect()
      if (bounds && bounds.bottom >= 0 && bounds.top <= window.innerHeight + PRELOAD_DISTANCE) advance()
    }
    window.addEventListener('scroll', check, { passive: true })
    window.addEventListener('resize', check)
    check()
    return () => { active = false; window.removeEventListener('scroll', check); window.removeEventListener('resize', check) }
  }, [limit, songs.length])

  return (
    <div className="mt-3">
      <p className="mb-2 text-sm text-white/65">{songs.length.toLocaleString()} {songs.length === 1 ? 'song' : 'songs'}</p>
      <ul className="space-y-2">
        {songs.slice(0, limit).map(song => (
          <li key={song.id}>
            <button
              type="button"
              className="flex min-h-12 w-full items-center justify-between gap-2 rounded-xl border border-white/10 bg-black/30 px-3 py-2 text-left hover:bg-black/40 disabled:opacity-60"
              disabled={queueDisabled || queued?.has(song.id)}
              onClick={() => onQueue(song.id)}
            >
              <span className="min-w-0 break-words">
                <span className="block text-sm font-semibold">{song.title}</span>
                <span className="block text-xs text-white/70">{song.artist}</span>
              </span>
              <span className="shrink-0 rounded-lg bg-[var(--accent-a)] px-3 py-1 text-sm font-semibold text-black">{queued?.has(song.id) ? 'Queued' : queueLabel}</span>
            </button>
          </li>
        ))}
      </ul>
      {limit < songs.length && <div ref={sentinel} className="h-1" aria-hidden="true" />}
    </div>
  )
}
