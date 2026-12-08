export function isFirstBattleScore(hasScored: boolean, scores?: readonly [number, number]): boolean {
  return scores !== undefined && !hasScored && scores.some(score => score > 0)
}
