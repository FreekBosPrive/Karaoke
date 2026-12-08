import { motion } from 'framer-motion'
import type { Battle } from '../state/battle'

/** Overlay only. No player or audio state is touched. */
export function BattleStageOverlay({ battle, songTitle }: { battle: Battle; songTitle: string }) {
  const active = battle.status === 'performing'
  const fighter = (index: 0 | 1) => {
    const singer = battle.singers[index]
    const highlighted = active && (battle.activeSinger === 'both' || battle.activeSinger === index)
    return (
      <motion.div key={singer.deviceId}
        initial={{ opacity: 0, x: index === 0 ? -140 : 140 }}
        animate={{ opacity: 1, x: 0, scale: highlighted ? 1.08 : 0.94 }}
        transition={{ type: 'spring', stiffness: 160, damping: 18 }}
        className={`min-w-0 rounded-2xl border-4 p-4 text-center shadow-2xl ${highlighted ? 'border-yellow-300 bg-purple-900/95' : 'border-white/30 bg-slate-900/85'}`}>
        <div aria-hidden className="text-6xl">{singer.fighter === 'female' ? '👩‍🎤' : '👨‍🎤'}</div>
        <div className="mt-2 truncate text-2xl font-black uppercase">{singer.name}</div>
        <div className="text-sm font-semibold text-amber-200">{highlighted ? 'SING!' : 'READY'}</div>
        {battle.status === 'inviting' && <div className="text-xs">{battle.decisions[singer.deviceId] === 'accept' ? 'ACCEPTED' : 'WAITING'}</div>}
      </motion.div>
    )
  }
  return (
    <aside aria-label="Karaoke battle" className="pointer-events-none absolute inset-x-6 top-[22%] z-[65] mx-auto max-w-4xl text-white">
      <motion.div initial={{ opacity: 0, scale: 0.8 }} animate={{ opacity: 1, scale: 1 }}
        className="rounded-3xl border-4 border-amber-400 bg-black/85 p-6 shadow-[0_0_60px_rgba(251,191,36,0.4)]">
        <div className="text-center text-sm font-black uppercase tracking-[0.3em] text-amber-300">Karaoke battle</div>
        <div className="my-4 grid grid-cols-[1fr_auto_1fr] items-center gap-4">
          {fighter(0)}
          <motion.div animate={{ scale: [1, 1.2, 1], rotate: [-5, 5, -5] }} transition={{ repeat: Infinity, duration: 1.3 }}
            className="text-5xl font-black italic text-yellow-300">VS</motion.div>
          {fighter(1)}
        </div>
        <div className="truncate text-center text-lg font-bold">{songTitle}</div>
        <div className="mt-2 text-center text-amber-200">{battle.status === 'inviting' ? 'Waiting for both fighters' : battle.status === 'confirmed' ? 'Challenge accepted!' : 'Battle in progress'}</div>
      </motion.div>
    </aside>
  )
}
