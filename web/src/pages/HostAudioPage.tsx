import { useEffect, useEffectEvent, useState } from 'react'
import { useKaraokeActions, useKaraokeState } from '../state/store'
import { MAX_PREVIEW_SECONDS, MIN_PREVIEW_SECONDS, maxFadeSeconds, type AudioLevels } from '../state/types'

const channels = [
  { key: 'youtube', label: 'YouTube' },
  { key: 'boom', label: 'Boom' },
  { key: 'applause', label: 'Applause' },
  { key: 'idle', label: 'Idle music' },
] as const

export function HostAudioPage() {
  return <AudioMixer />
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
      if (remaining.idleMusicEnabled === levels.idleMusicEnabled) delete remaining.idleMusicEnabled
      return remaining
    })
    setMessage(saved ? '' : 'Couldn’t save the audio settings. Try changing the setting again.')
    setSaving(false)
  })

  useEffect(() => {
    if (!pending || saving) return
    const timer = window.setTimeout(() => { void saveLevels() }, 100)
    return () => window.clearTimeout(timer)
  }, [pending, saving])

  return (
    <section className="mt-4 max-w-xl rounded-2xl border border-white/10 bg-white/5 p-5" aria-labelledby="host-settings-heading">
      <h1 id="host-settings-heading" className="text-xl font-semibold">Settings</h1>
      <h2 className="mt-4 text-lg font-semibold">Stage audio</h2>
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
      <label className="mt-6 flex cursor-pointer items-center justify-between gap-4 rounded-xl bg-black/30 p-3">
        <span>
          <span className="block font-semibold">Idle music crossfade player</span>
          <span id="idle-music-help" className="block text-sm text-white/70">Turn off to close both idle music players. Karaoke and party playback are unaffected.</span>
        </span>
        <input type="checkbox" role="switch" aria-label="Idle music crossfade player" aria-describedby="idle-music-help"
          checked={levels.idleMusicEnabled}
          className="relative h-7 w-12 shrink-0 cursor-pointer appearance-none rounded-full border border-white/40 bg-white/10 before:absolute before:left-0.5 before:top-0.5 before:h-5 before:w-5 before:rounded-full before:bg-white before:transition-transform checked:bg-[var(--accent-a)] checked:before:translate-x-5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2"
          onChange={event => {
            const idleMusicEnabled = event.currentTarget.checked
            setDraft(previous => ({ ...previous, idleMusicEnabled }))
            setMessage('')
          }} />
      </label>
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
