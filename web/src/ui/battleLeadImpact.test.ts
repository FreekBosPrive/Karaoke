import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import { isFirstBattleScore } from './battleLeadImpact.ts'

test('the first battle score does not trigger a lead impact', () => {
  assert.equal(isFirstBattleScore(false, [1, 0]), true)
  assert.equal(isFirstBattleScore(false, [0, 1]), true)
  assert.equal(isFirstBattleScore(false, [0, 0]), false)
})

test('later leads and normal karaoke retain their effects', () => {
  assert.equal(isFirstBattleScore(true, [1, 2]), false)
  assert.equal(isFirstBattleScore(true, [0, 1]), false)
  assert.equal(isFirstBattleScore(false), false)
})
