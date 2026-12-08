import { activeBattleSinger, type Battle } from '../state/battle'
import { motion, useReducedMotion } from 'framer-motion'
import { GuestCharacter } from './GuestCharacter'

export function BattleSingers({ battle, resultVisible = true }: { battle: Battle; resultVisible?: boolean }) {
  const active = activeBattleSinger(battle)
  const reducedMotion = useReducedMotion()
  return <div aria-label="Battle singers" className="pointer-events-none absolute inset-0 z-40">
    {battle.singers.map((singer, index) => {
      const singing = active === 'both' || active === index
      const finished = battle.status === 'finished'
      const winner = index === battle.winner
      const visible = !finished || (winner && resultVisible)
      const inColor = finished ? winner : singing
      return <motion.div key={singer.entryId} aria-label={`${singer.name}: ${finished ? winner ? 'winner' : 'runner-up' : singing ? 'singing' : 'waiting'}`}
        initial={false} animate={{ opacity: visible ? 1 : 0 }}
        transition={{ duration: reducedMotion ? 0 : .65, delay: reducedMotion || !finished || !winner || visible ? 0 : .65 }}
        data-singing={singing} className={`absolute top-1/2 w-[clamp(4rem,13vw,12rem)] -translate-y-1/2 ${index === 0 ? 'left-3' : 'right-3'}`}>
        <div className="transition-[filter] duration-300 motion-reduce:transition-none" style={{ filter: inColor ? 'grayscale(0)' : 'grayscale(1)' }}>
          <GuestCharacter guestId={singer.guestId} fighter={singer.fighter} className="w-full shadow-xl" />
        </div>
        <div className="mt-1 truncate rounded bg-black/75 px-2 py-1 text-center text-sm font-bold text-white">{singer.name}</div>
      </motion.div>
    })}
  </div>
}
