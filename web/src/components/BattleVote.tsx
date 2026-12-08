import type { Battle } from '../state/battle'

type Props = {
  battle: Battle
  deviceId: string
  onVote: (singer: 0 | 1) => void
  busy?: boolean
}

/** Voting UI only. Votes must be validated and persisted by the server. */
export function BattleVote({ battle, deviceId, onVote, busy = false }: Props) {
  if (battle.status !== 'voting' && battle.status !== 'tiebreak') return null
  const participant = battle.singers.some(s => s.deviceId === deviceId)
  const voted = battle.votes[deviceId] !== undefined
  const disabled = busy || participant || voted || !deviceId
  return (
    <section className="rounded-xl border border-amber-400 bg-slate-950 p-5 text-white" aria-label="Karaoke battle vote">
      <h2 className="text-xl font-black uppercase">{battle.status === 'tiebreak' ? 'Sudden death!' : 'Choose the winner!'}</h2>
      <p className="mt-2 text-sm text-white/70">One vote per device per round. The winner takes all votes as leaderboard points.</p>
      <div className="mt-4 grid grid-cols-2 gap-3">
        {battle.singers.map((singer, index) => (
          <button key={singer.deviceId} type="button" disabled={disabled}
            onClick={() => onVote(index as 0 | 1)}
            className="min-h-14 rounded-lg bg-amber-400 px-3 font-bold text-black disabled:opacity-40">
            {singer.name}
          </button>
        ))}
      </div>
      {participant && <p className="mt-3 text-sm">Battling singers cannot vote.</p>}
      {voted && <p role="status" className="mt-3 text-sm">Vote received. Waiting for the result.</p>}
    </section>
  )
}
