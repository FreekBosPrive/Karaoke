import { useReducedMotion } from 'framer-motion'
import { ChristmasSnow } from './ChristmasSnow'

export default function ChristmasStageIdle({ animate, showLeader }: { animate: boolean; showLeader: boolean }) {
  const reducedMotion = useReducedMotion()
  return (
    <div className="absolute inset-0 overflow-hidden bg-[#081634]">
      <div className={`absolute inset-x-4 bottom-6 sm:inset-x-8 ${showLeader ? 'top-36' : 'top-24'}`}>
        <img src="/images/christmas-gfg-background.png" alt="Gauss Fusion Christmas karaoke party. Choose a song or cheer for the singers."
          className="h-full w-full object-contain" />
      </div>
      {animate && !reducedMotion && <ChristmasSnow />}
    </div>
  )
}
