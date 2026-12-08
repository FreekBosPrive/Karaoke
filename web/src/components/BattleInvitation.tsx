import type { Battle, BattleChoice } from '../state/battle'

type Props = {
  battle: Battle
  deviceId: string
  onRespond: (choice: BattleChoice) => void
}

/** Presentational only: the server must validate identity and persist decisions. */
export function BattleInvitation({ battle, deviceId, onRespond }: Props) {
  if (battle.status !== 'inviting') return null
  const me = battle.singers.find(s => s.deviceId === deviceId)
  if (!me || battle.decisions[deviceId]) return null
  const opponent = battle.singers.find(s => s.deviceId !== deviceId)
  return (
    <section role="dialog" aria-modal="false" aria-labelledby="battle-invite-title"
      className="rounded-xl border border-amber-400 bg-slate-950 p-5 text-white shadow-xl">
      <h2 id="battle-invite-title" className="text-xl font-black uppercase">Karaoke battle?</h2>
      <p className="mt-2">{opponent?.name ?? 'Another singer'} requested the same song. Challenge accepted?</p>
      <p className="mt-2 text-sm text-slate-300">If either singer declines, both keep separate performances.</p>
      <div className="mt-4 flex gap-3">
        <button type="button" onClick={() => onRespond('accept')}
          className="rounded bg-green-600 px-5 py-3 font-bold">Accept</button>
        <button type="button" onClick={() => onRespond('decline')}
          className="rounded bg-slate-600 px-5 py-3 font-bold">Decline</button>
      </div>
    </section>
  )
}
