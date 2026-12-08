import { activeBattleSinger, type Battle } from '../state/battle'

type Singer = 0 | 1 | 2

type Props = {
  battle: Battle
  onHandoff: (singer: Singer) => void
  disabled?: boolean
}

/** Host-only presentation. Callbacks must be backed by authorized, persistent actions. */
export function BattleHostControls({ battle, onHandoff, disabled = false }: Props) {
  if (battle.status !== 'performing') return null
  const choices: { id: Singer; label: string }[] = [
    { id: 0, label: battle.singers[0].name },
    { id: 1, label: battle.singers[1].name },
    { id: 2, label: 'Both singing' },
  ]
  return (
    <section aria-label="Karaoke battle singer handoff" className="rounded-xl border border-amber-400/50 bg-slate-950 p-4 text-white">
      <h2 className="mb-3 text-lg font-bold">Battle: who sings now?</h2>
      <div className="grid grid-cols-3 gap-2">
        {choices.map(choice => (
          <button key={choice.id} type="button" disabled={disabled}
            aria-pressed={activeBattleSinger(battle) === choice.id}
            onClick={() => onHandoff(choice.id)}
            className={`min-h-12 rounded-lg border px-2 py-3 font-bold disabled:opacity-50 ${activeBattleSinger(battle) === choice.id ? 'border-amber-300 bg-amber-400 text-black' : 'border-white/30 bg-white/10'}`}>
            {choice.label} · {choice.id === 2 ? 'Full points each' : (battle.scores?.[choice.id] ?? 0)}
          </button>
        ))}
      </div>
      <p className="mt-2 text-xs text-white/60">In Both mode, each reaction gives its full points to both singers. Playback continues uninterrupted.</p>
    </section>
  )
}
