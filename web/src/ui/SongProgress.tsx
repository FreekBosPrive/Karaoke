import { usePlaybackProgress } from '../state/store'

export function SongProgress({ entryId, party = false }: { entryId?: string; party?: boolean }) {
  const progress = usePlaybackProgress(party ? 'party.progress' : 'progress')
  const timing = entryId && progress?.entryId === entryId ? progress : undefined
  const seconds = timing ? Math.ceil(timing.duration - timing.position) : 0
  const time = entryId && !timing ? '--:--' : `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`

  return (
    <div className="mt-3 flex items-center gap-3">
      <progress aria-label="Song playback progress" className="h-2 min-w-0 flex-1 accent-[var(--accent-a)]" max={timing?.duration ?? 1} value={timing?.position ?? 0} />
      <span className="font-mono text-sm tabular-nums text-white/80" aria-label={entryId && !timing ? 'Waiting for playback time from Karaoke Stage' : `${time} remaining`}>{time}</span>
    </div>
  )
}
