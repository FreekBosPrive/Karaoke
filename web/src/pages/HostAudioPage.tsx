import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useKaraokeActions, useKaraokeState } from '../state/store'
import type { AudioLevels } from '../state/types'
import { Shell } from '../ui/Shell'
import { HostGate } from './HostPage'

const channels = [
  { key: 'youtube', label: 'YouTube' },
  { key: 'boom', label: 'Boom' },
  { key: 'applause', label: 'Applause' },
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
  const changed = channels.some(({ key }) => levels[key] !== audioLevels[key])

  async function apply() {
    setSaving(true)
    setMessage('')
    const saved = await dispatch({ type: 'audio.setLevels', levels })
    if (saved) setDraft({})
    setMessage(saved ? 'Audio levels saved.' : 'Couldn’t save the audio levels. Please try again.')
    setSaving(false)
  }

  return (
    <form className="mt-4 max-w-xl rounded-2xl border border-white/10 bg-white/5 p-5" onSubmit={event => {
      event.preventDefault()
      if (changed && !saving) void apply()
    }}>
      <h1 className="text-xl font-semibold">Stage audio</h1>
      <p className="mt-1 text-sm text-white/70">Adjust each channel on the Windows video wall. Set a channel to 0% to mute it.</p>
      <div className="mt-5 space-y-4">
        {channels.map(({ key, label }) => (
          <div key={key} className="rounded-xl bg-black/30 p-3">
            <div className="flex justify-between gap-3">
              <label htmlFor={`audio-${key}`} className="font-semibold">{label}</label>
              <span className="tabular-nums text-white/80">{levels[key]}%</span>
            </div>
            <input id={`audio-${key}`} type="range" min={0} max={100} value={levels[key]} disabled={saving}
              aria-valuetext={`${levels[key]} percent`} className="mt-2 w-full accent-[var(--accent-a)]"
              onChange={event => {
                const value = event.currentTarget.valueAsNumber
                setDraft(previous => ({ ...previous, [key]: value }))
                setMessage('')
              }} />
          </div>
        ))}
      </div>
      <button type="submit" disabled={!changed || saving} className="mt-5 rounded-xl bg-[var(--accent-a)] px-4 py-2 font-semibold text-black disabled:opacity-40">
        {saving ? 'Applying…' : 'Apply levels'}
      </button>
      <p className="mt-2 text-sm text-white/80" role="status">{message}</p>
    </form>
  )
}
