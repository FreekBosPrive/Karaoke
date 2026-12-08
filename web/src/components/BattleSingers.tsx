import { activeBattleSinger, type Battle } from '../state/battle'
import { GuestCharacter } from './GuestCharacter'

export function BattleSingers({ battle }: { battle: Battle }) {
  const active = activeBattleSinger(battle)
  return <div aria-label="Battle singers" className="pointer-events-none absolute inset-0 z-40">
    {battle.singers.map((singer, index) => {
      const singing = active === 'both' || active === index
      return <div key={singer.entryId} aria-label={`${singer.name}: ${singing ? 'singing' : 'waiting'}`}
        data-singing={singing} className={`absolute top-1/2 w-[clamp(4rem,13vw,12rem)] -translate-y-1/2 ${index === 0 ? 'left-3' : 'right-3'}`}>
        <div className="transition-[filter] duration-300 motion-reduce:transition-none" style={{ filter: singing ? 'grayscale(0)' : 'grayscale(1)' }}>
          <GuestCharacter guestId={singer.guestId} fighter={singer.fighter} className="w-full shadow-xl" />
        </div>
        <div className="mt-1 truncate rounded bg-black/75 px-2 py-1 text-center text-sm font-bold text-white">{singer.name}</div>
      </div>
    })}
  </div>
}
