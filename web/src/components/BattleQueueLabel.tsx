import type { Battle } from '../state/battle'

export const battleQueueSurface = 'border-fuchsia-400/50 bg-gradient-to-r from-fuchsia-500/20 via-violet-500/15 to-sky-500/15'

export function BattleQueueLabel({ battle, song, playing = false }: { battle: Battle; song: string; playing?: boolean }) {
  return (
    <div className="min-w-0 break-words">
      <div className="mb-1 inline-block rounded-full bg-fuchsia-200 px-2 py-0.5 text-[10px] font-black uppercase tracking-widest text-fuchsia-950">
        {playing ? 'Battle · Now' : 'Battle'}
      </div>
      <div className="text-sm font-bold text-white">
        {battle.singers[0].name} <span className="text-xs uppercase text-fuchsia-200">vs</span> {battle.singers[1].name}
      </div>
      <div className="text-xs text-white/75">{song}</div>
    </div>
  )
}
