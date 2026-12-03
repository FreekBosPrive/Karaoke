'use strict'

const test = require('node:test')
const assert = require('node:assert/strict')
const { afterPartyResults } = require('./afterPartyResults')

const performance = (id, singerName, singerDeviceId, score, finishedAt, extra) => ({
  id, singerName, singerDeviceId, score, finishedAt,
  song: { title: `Song ${id}`, youtubeId: 'abcdefghijk' }, ...extra,
})

test('after-party standings keep every singer’s best performance and offer all the winner’s songs', () => {
  const history = [
    performance('second', 'Closer', 'd1', 18, '2026-12-03T19:04:00Z'),
    performance('first', 'Renamed', 'd1', 42, '2026-12-03T19:03:00Z'),
    performance('other', 'Star', 'd2', 41, '2026-12-03T19:02:00Z'),
    performance('unfinished', 'Excluded', 'd3', 99, undefined),
  ]
  const { standings, encore, facts } = afterPartyResults({ history, leaderboard: [] })
  assert.deepEqual(standings.map(entry => entry.id), ['first', 'other'])
  assert.deepEqual(encore.map(entry => entry.id), ['second', 'first'])
  assert.ok(facts.includes('Renamed edged out Star by a single point!'))
  assert.ok(facts.includes('Star opened the show, and Closer got the last word.'))
  assert.ok(facts.includes('Renamed racked up 60 points across 2 songs.'))
  assert.ok(!JSON.stringify({ standings, encore, facts }).includes('singerDeviceId'))
  assert.equal(history.length, 4)
})

test('ties favor the earlier performance and a missing video does not invalidate the winner', () => {
  const history = [
    performance('later', 'Later', '', 9, '2026-12-03T19:02:00Z'),
    performance('earlier', 'Earlier', '', 9, '2026-12-03T19:01:00Z', { song: null }),
  ]
  const results = afterPartyResults({ history })
  assert.deepEqual(results.standings.map(entry => entry.id), ['earlier', 'later'])
  assert.deepEqual(results.encore, [])
  assert.deepEqual(results.facts, [])
})
