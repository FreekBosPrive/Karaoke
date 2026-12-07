import { BURST_CAPACITY, type readBurst } from '../state/reactionBurst'
import { getTheme } from '../theme/getTheme'
import { SingerScoreBar } from './SingerScoreBar'

export function ReactionBurstMeter({ level, themeId }: { level: ReturnType<typeof readBurst>; themeId: string }) {
  const percent = level.charge / BURST_CAPACITY * 100
  const christmas = themeId === 'gauss-fusion-christmas'
  return (
    <div className="reaction-burst mt-3">
      <div className="relative z-[2] text-xs font-semibold text-white/75" role="status">
        {level.locked ? 'Cooling down — wait until empty' : 'Burst buffer'}
      </div>
      <div className={christmas ? 'gauss-light-string' : 'reaction-burst-effects'} role="progressbar" aria-label="Burst buffer" aria-valuenow={Math.round(percent)}>
        {christmas ? Array.from({ length: BURST_CAPACITY }, (_, index) => (
          <i key={index} aria-hidden="true" className={index < Math.ceil(level.charge) ? 'gauss-light-lit' : undefined} />
        )) : <SingerScoreBar
          name=""
          scoreStyle={getTheme(themeId).singerScoreStyle ?? 'neon'}
          fillPct={percent}
          leaderFillPct={100}
          playingEntryId="burst-buffer"
          isAhead={level.locked}
          compact
        />}
      </div>
    </div>
  )
}
