import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import { audiencePromptMs, audiencePrompts, audienceQuietMs, createAudiencePromptTimer } from './audiencePrompts.ts'

function fakeClock() {
  let now = 0
  let id = 0
  const pending = new Map<number, { at: number; callback: () => void }>()
  return {
    setTimeout(callback: () => void, delay: number) {
      const next = ++id
      pending.set(next, { at: now + delay, callback })
      return next as unknown as ReturnType<typeof setTimeout>
    },
    clearTimeout(timer: ReturnType<typeof setTimeout>) { pending.delete(timer as unknown as number) },
    advance(duration: number) {
      const end = now + duration
      while (true) {
        const next = [...pending.entries()].sort((first, second) => first[1].at - second[1].at)[0]
        if (!next || next[1].at > end) break
        now = next[1].at
        pending.delete(next[0])
        next[1].callback()
      }
      now = end
    },
  }
}

test('quiet periods show a short prompt; any reaction hides it and resets the timer', () => {
  const clock = fakeClock()
  const shown: Array<string | null> = []
  const timer = createAudiencePromptTimer(value => shown.push(value), clock, () => .5)
  clock.advance(audienceQuietMs - 1)
  assert.deepEqual(shown, [])
  timer.activity()
  clock.advance(audienceQuietMs - 1)
  assert.deepEqual(shown, [null])
  clock.advance(1)
  assert.ok(shown.at(-1))
  timer.activity()
  assert.equal(shown.at(-1), null)
  clock.advance(audienceQuietMs)
  assert.ok(shown.at(-1))
  clock.advance(audiencePromptMs)
  assert.equal(shown.at(-1), null)
  timer.stop()
  const count = shown.length
  clock.advance(audienceQuietMs * 3)
  assert.equal(shown.length, count)
})

test('prompts are shuffled without repeats until every message has been shown', () => {
  const clock = fakeClock()
  const shown: string[] = []
  const timer = createAudiencePromptTimer(value => { if (value) shown.push(value) }, clock, () => .5)
  clock.advance((audienceQuietMs + audiencePromptMs) * audiencePrompts.length + audienceQuietMs)
  assert.ok(audiencePrompts.length >= 20)
  assert.equal(new Set(shown.slice(0, audiencePrompts.length)).size, audiencePrompts.length)
  assert.notEqual(shown[audiencePrompts.length - 1], shown[audiencePrompts.length])
  timer.stop()
})
