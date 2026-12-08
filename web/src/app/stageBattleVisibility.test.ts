import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import { canShowStageBattle } from './stageBattleVisibility.ts'

test('battle presentations remain visible over pre-party video', () => {
  assert.equal(canShowStageBattle(false, false, true, 'pre-party'), true)
  assert.equal(canShowStageBattle(false, false, false, 'pre-party'), true)
})

test('battle presentations do not interrupt karaoke or its result', () => {
  assert.equal(canShowStageBattle(true, false, true, 'pre-party'), false)
  assert.equal(canShowStageBattle(false, true, true, 'pre-party'), false)
  assert.equal(canShowStageBattle(true, false, false, 'karaoke'), false)
  assert.equal(canShowStageBattle(false, true, false, 'karaoke'), false)
})

test('other party videos retain their existing behavior', () => {
  assert.equal(canShowStageBattle(false, false, true, 'after-party'), false)
  assert.equal(canShowStageBattle(false, false, true, undefined), false)
  assert.equal(canShowStageBattle(false, false, false, 'after-party'), true)
})
