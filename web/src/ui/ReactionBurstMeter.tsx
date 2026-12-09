import { BURST_CAPACITY, type readBurst } from '../state/reactionBurst'
import { getTheme } from '../theme/getTheme'
import { SingerScoreBar } from './SingerScoreBar'

export function ReactionBurstMeter({ level, themeId }: { level: ReturnType<typeof readBurst>; themeId: string }) {
  const percent = level.charge / BURST_CAPACITY * 100
  // Reuse the 70s Retro afterburn animation for the Christmas Artist burst buffer.
  const scoreStyle = themeId === 'gauss-fusion-christmas'
    ? 'afterburn'
    : getTheme(themeId).singerScoreStyle ?? 'neon'

  return (
    <div className="reaction-burst mt-3">
      <div className="relative z-[2] text-xs font-semibold text-white/75" role="status">
        {level.locked ? 'Cooling down — wait until empty' : 'Burst buffer'}
      </div>
      <div className="reaction-burst-effects" role="progressbar" aria-label="Burst buffer" aria-valuenow={Math.round(percent)}>
        <SingerScoreBar
          name=""
          scoreStyle={scoreStyle}
          fillPct={percent}
          leaderFillPct={100}
          playingEntryId="burst-buffer"
          isAhead={level.locked}
          compact
        />
      </div>
    </div>
  )
}
