import { useEffect, useEffectEvent, useState } from 'react'
import { Link } from 'react-router-dom'
import { useKaraokeActions, useKaraokeState } from '../state/store'
import { MAX_PREVIEW_SECONDS, MIN_PREVIEW_SECONDS, maxFadeSeconds, type AudioLevels } from '../state/types'
import { Shell } from '../ui/Shell'
import { HostGate } from './HostPage'

const channels = [
  { key: 'youtube', label: 'YouTube' },
  { key: 'boom', label: 'Boom' },
  { key: 'applause', label: 'Applause' },
  { key: 'idle', label: 'Idle music' },
] as const

export function HostAudioPage() {
  useEffect(() => { document.title = 'Karaoke (host) — Audio' }, [])

  return (
    <Shell title="Karaoke • Audio" showNav={false}>
      <HostGate>
        <Link to="/host" reloadDocument className="text-sm text-white/80 hover:text-white">← Back to Host</Link>
        <AudioMixer />
      </HostGate>
    </Shell>
  )
}

function AudioMixer() {
  const { audioLevels } = useKaraokeState()
  const { dispatch } = useKaraokeActions()
  const [draft, setDraft] = useState<Partial<AudioLevels>>({})
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState('')
  const levels = { ...audioLevels, ...draft }
  const timing = [
    { key: 'previewSeconds', label: 'Preview length', min: MIN_PREVIEW_SECONDS, max: MAX_PREVIEW_SECONDS },
    { key: 'fadeSeconds', label: 'Crossfade length', min: 0, max: maxFadeSeconds(levels.previewSeconds) },
  ] as const
  const pending = Object.keys(draft).length > 0

  const saveLevels = useEffectEvent(async () => {
    setSaving(true)
    const saved = await dispatch({ type: 'audio.setLevels', levels })
    setDraft(current => {
      const remaining = { ...current }
      for (const { key } of [...channels, ...timing]) {
        if (remaining[key] === levels[key]) delete remaining[key]
      }
      return remaining
    })
    setMessage(saved ? '' : 'Couldn’t save the audio settings. Move a slider to try again.')
    setSaving(false)
  })

  useEffect(() => {
    if (!pending || saving) return
    const timer = window.setTimeout(() => { void saveLevels() }, 100)
    return () => window.clearTimeout(timer)
  }, [pending, saving])

  return (
    <section className="mt-4 max-w-xl rounded-2xl border border-white/10 bg-white/5 p-5" aria-labelledby="stage-audio-heading">
      <h1 id="stage-audio-heading" className="text-xl font-semibold">Stage audio</h1>
      <p className="mt-1 text-sm text-white/70">Volume changes apply automatically on the Windows video wall. Set a channel to 0% to mute it.</p>
      <div className="mt-5 space-y-4">
        {channels.map(({ key, label }) => (
          <div key={key} className="rounded-xl bg-black/30 p-3">
            <div className="flex justify-between gap-3">
              <label htmlFor={`audio-${key}`} className="font-semibold">{label}</label>
              <span className="tabular-nums text-white/80">{levels[key]}%</span>
            </div>
            <input id={`audio-${key}`} type="range" min={0} max={100} value={levels[key]}
              aria-valuetext={`${levels[key]} percent`} className="mt-2 w-full accent-[var(--accent-a)]"
              onChange={event => {
                const value = event.currentTarget.valueAsNumber
                setDraft(previous => ({ ...previous, [key]: value }))
                setMessage('')
              }} />
          </div>
        ))}
      </div>
      <h2 className="mt-6 text-lg font-semibold">Idle music timing</h2>
      <p className="mt-1 text-sm text-white/70">The preview length includes the fade-out. Set the crossfade to 0 seconds for an instant switch.</p>
      <div className="mt-3 space-y-4">
        {timing.map(({ key, label, min, max }) => (
          <div key={key} className="rounded-xl bg-black/30 p-3">
            <div className="flex justify-between gap-3">
              <label htmlFor={`audio-${key}`} className="font-semibold">{label}</label>
              <span className="tabular-nums text-white/80">{levels[key]} s</span>
            </div>
            <input id={`audio-${key}`} type="range" min={min} max={max} value={levels[key]}
              aria-valuetext={`${levels[key]} seconds`} className="mt-2 w-full accent-[var(--accent-a)]"
              onChange={event => {
                const value = event.currentTarget.valueAsNumber
                setDraft(previous => {
                  const fade = previous.fadeSeconds ?? audioLevels.fadeSeconds
                  return key === 'previewSeconds' && fade > maxFadeSeconds(value)
                    ? { ...previous, previewSeconds: value, fadeSeconds: maxFadeSeconds(value) }
                    : { ...previous, [key]: value }
                })
                setMessage('')
              }} />
          </div>
        ))}
      </div>
      <p className="mt-2 text-sm text-white/80" role="status">{pending || saving ? 'Saving audio settings…' : message}</p>
    </section>
  )
}
