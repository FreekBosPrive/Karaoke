'use strict'

const test = require('node:test')
const assert = require('node:assert/strict')
const { afterPartyResults } = require('./afterPartyResults')

const performance = (id, singerName, singerDeviceId, score, finishedAt, extra) => ({
  id, singerName, singerDeviceId, score, finishedAt,
  song: { artist: 'Original Artist', title: `Song ${id}`, youtubeId: id.padEnd(11, '_').slice(0, 11) }, ...extra,
})

test('after-party standings keep every singer’s best performance and offer all the winner’s songs', () => {
  const history = [
    performance('second', 'closer', 'd1', 18, '2026-12-03T19:04:00Z'),
    performance('first', 'Closer', 'd1', 42, '2026-12-03T19:03:00Z'),
    performance('other', 'Star', 'd2', 41, '2026-12-03T19:02:00Z'),
    performance('unfinished', 'Excluded', 'd3', 99, undefined),
  ]
  const { performances, standings, encore, facts } = afterPartyResults({ history, leaderboard: [] })
  assert.deepEqual(performances, [
    { id: 'first', singerName: 'Closer', songTitle: 'Original Artist — Song first', score: 42 },
    { id: 'other', singerName: 'Star', songTitle: 'Original Artist — Song other', score: 41 },
    { id: 'second', singerName: 'closer', songTitle: 'Original Artist — Song second', score: 18 },
  ])
  assert.deepEqual(standings.map(entry => entry.id), ['first', 'other'])
  assert.deepEqual(encore.map(entry => entry.id), ['second', 'first'])
  assert.ok(facts.some(fact => fact.startsWith('Closer beat Star by ONE point.')))
  assert.ok(facts.some(fact => fact.startsWith('Star opened the show. closer closed it.')))
  assert.ok(facts.some(fact => fact.startsWith('Closer banked 60 points across 2 songs.')))
  assert.ok(facts.every(fact => fact.match(/\p{Extended_Pictographic}/gu)?.length === 1))
  assert.ok(!JSON.stringify({ standings, encore, facts }).includes('singerDeviceId'))
  assert.equal(history.length, 4)
})

test('all ranked singers queued from the host browser remain visible, even beyond the Karaoke top 20', () => {
  const finishedAt = '2026-12-03T19:00:00Z'
  const history = Array.from({ length: 25 }, (_, index) => performance(`entry-${index}`, `Singer ${index + 1}`, 'host-browser', 25 - index, finishedAt))
  history.push(performance('repeat', ' singer 1 ', 'host-browser', 1, finishedAt))
  const { performances, standings, encore } = afterPartyResults({ history, leaderboard: history.slice(0, 20) })
  assert.equal(performances.length, 26)
  assert.equal(performances.at(-1).id, 'repeat')
  assert.deepEqual(standings.map(entry => entry.singerName), history.slice(0, 25).map(entry => entry.singerName))
  assert.deepEqual(encore.map(entry => entry.id), ['entry-0', 'repeat'])
})

test('ties favor the earlier performance and a missing video does not invalidate the winner', () => {
  const history = [
    performance('later', 'Later', '', 9, '2026-12-03T19:02:00Z'),
    performance('earlier', 'Earlier', '', 9, '2026-12-03T19:01:00Z', { song: null }),
  ]
  const results = afterPartyResults({ history })
  assert.deepEqual(results.performances.map(entry => entry.id), ['earlier', 'later'])
  assert.deepEqual(results.standings.map(entry => entry.id), ['earlier', 'later'])
  assert.deepEqual(results.encore, [])
  assert.deepEqual(results.facts, [])
})

test('Mic Drop celebrates an unbeaten opener, a one-song win, a streak, shared songs, and steady scores', () => {
  const sharedSong = { title: 'Dancing Queen', youtubeId: 'abcdefghijk' }
  const history = [
    performance('sixth', 'Maya', 'd2', 30, '2026-12-03T19:06:00Z', { song: sharedSong }),
    performance('fifth', 'Sam', 'd3', 26, '2026-12-03T19:05:00Z'),
    performance('fourth', 'MAYA', 'd2', 32, '2026-12-03T19:04:00Z', { song: sharedSong }),
    performance('third', 'Maya', 'd2', 31, '2026-12-03T19:03:00Z'),
    performance('second', 'Maya', 'd2', 30, '2026-12-03T19:02:00Z', { song: sharedSong }),
    performance('first', 'Jo', 'd1', 42, '2026-12-03T19:01:00Z', { song: sharedSong }),
  ]
  const { facts } = afterPartyResults({ history })
  for (const prefix of [
    'Jo sang exactly one song and won.',
    'Jo set the winning score on the very first song.',
    'MAYA sang 3 songs back to back.',
    '“Dancing Queen” got 2 different singers.',
    'MAYA sang 4 times and scored within 2 points of each other.',
  ]) assert.ok(facts.some(fact => fact.startsWith(prefix)), prefix)
  assert.ok(facts.every(fact => fact.match(/\p{Extended_Pictographic}/gu)?.length === 1))
})

test('Mic Drop recognizes a top-score tie without calling it a solo win', () => {
  const history = [
    performance('fourth', 'Sam', 'd4', 15, '2026-12-03T19:04:00Z'),
    performance('third', 'Nina', 'd3', 42, '2026-12-03T19:03:00Z'),
    performance('second', 'Maya', 'd2', 42, '2026-12-03T19:02:00Z'),
    performance('first', 'Jo', 'd1', 42, '2026-12-03T19:01:00Z'),
  ]
  const { facts } = afterPartyResults({ history })
  assert.ok(facts.some(fact => fact.startsWith('Jo and Maya (plus 1 more) hit the same top score: 42.')))
  assert.ok(!facts.some(fact => /exactly one song and won|set the winning score|different singers/.test(fact)))
})
