import { useEffect, useRef, useState } from 'react'
import type { Battle } from '../state/battle'

const DECISION_MS = 10_000
const POSITION_MS = 5_000
type Outcome = { id: string; phase: 'decision' | 'position' }

export function useStageBattlePresentation(battles: readonly Battle[] | undefined, ready: boolean, visible: boolean) {
  const previous = useRef<Map<string, Battle['status']> | null>(null)
  const [outcomes, setOutcomes] = useState<Outcome[]>([])

  useEffect(() => {
    if (!ready) return
    const current = battles ?? []
    const before = previous.current
    previous.current = new Map(current.map(battle => [battle.id, battle.status]))
    if (!before) return
    const decided = current.filter(battle => before.get(battle.id) === 'inviting' &&
      (battle.status === 'confirmed' || battle.status === 'declined' && Object.values(battle.decisions).includes('decline')))
    setOutcomes(existing => {
      const kept = existing.filter(outcome => current.some(battle => battle.id === outcome.id && (battle.status === 'confirmed' || battle.status === 'declined')))
      const added = decided.filter(battle => !kept.some(outcome => outcome.id === battle.id)).map(battle => ({ id: battle.id, phase: 'decision' as const }))
      return kept.length === existing.length && !added.length ? existing : [...kept, ...added]
    })
  }, [battles, ready])

  const outcome = outcomes.find(item => battles?.some(battle => battle.id === item.id && (battle.status === 'confirmed' || battle.status === 'declined')))
  const battle = outcome ? battles?.find(item => item.id === outcome.id) : battles?.find(item => item.status === 'inviting')
  const outcomeId = outcome?.id
  const outcomePhase = outcome?.phase

  useEffect(() => {
    if (!visible || !outcomeId || !outcomePhase) return
    const timer = window.setTimeout(() => setOutcomes(existing => existing.flatMap(item => {
      if (item.id !== outcomeId || item.phase !== outcomePhase) return [item]
      return item.phase === 'decision' ? [{ ...item, phase: 'position' }] : []
    })), outcomePhase === 'decision' ? DECISION_MS : POSITION_MS)
    return () => window.clearTimeout(timer)
  }, [outcomeId, outcomePhase, visible])

  return { battle, phase: outcome?.phase ?? 'invitation' }
}
