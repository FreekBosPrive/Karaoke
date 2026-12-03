'use strict'

const singerKey = entry => entry.singerDeviceId || entry.singerName.trim().toLowerCase()

function afterPartyResults(state) {
  const completed = (state.history || []).filter(entry => typeof entry.finishedAt === 'string' && Number.isFinite(entry.score) && entry.singerName?.trim())
  const ranked = [...completed].sort((left, right) => right.score - left.score || left.finishedAt.localeCompare(right.finishedAt))
  const best = new Map()
  for (const entry of ranked) if (!best.has(singerKey(entry))) best.set(singerKey(entry), entry)
  const standings = [...best.values()].map(({ id, singerName, score, song }) => ({ id, singerName, score, songTitle: song?.title || '' }))
  const winner = ranked[0]
  const encore = winner ? completed.filter(entry => singerKey(entry) === singerKey(winner) && /^[a-zA-Z0-9_-]{11}$/.test(entry.song?.youtubeId ?? ''))
    .map(({ id, singerName, song }) => ({ id, singerName, songTitle: song.title, youtubeId: song.youtubeId })) : []
  const facts = []
  const counts = new Map()
  const first = new Map()
  for (const entry of [...completed].reverse()) {
    const key = singerKey(entry)
    if (!first.has(key)) first.set(key, entry)
    counts.set(key, { name: best.get(key).singerName, count: (counts.get(key)?.count || 0) + 1 })
  }
  const [busiest, runnerUp] = [...counts.values()].sort((left, right) => right.count - left.count)
  if (busiest?.count >= 2 && busiest.count > (runnerUp?.count ?? 0)) facts.push(`${busiest.name} took the mic ${busiest.count} times, more than anyone else.`)
  if (completed.length >= 3) facts.push(`${standings.length} singers completed ${completed.length} performances tonight.`)
  if (standings.length > 1 && standings[0].score - standings[1].score === 1) facts.push('First and second place were separated by a single point!')
  const positive = completed.filter(entry => entry.score > 0)
  if (positive.length >= 3) facts.push(`Together, tonight’s performances earned ${positive.reduce((sum, entry) => sum + entry.score, 0).toLocaleString('en-US')} points.`)
  for (const [key, top] of best) {
    const earliest = first.get(key)
    if (earliest && earliest.id !== top.id && top.score - earliest.score >= 5) facts.push(`${top.singerName} improved on their first performance by ${top.score - earliest.score} points.`)
  }
  const consecutive = [...completed].reverse()
  let biggestJump = 0
  for (let index = 1; index < consecutive.length; index++) biggestJump = Math.max(biggestJump, consecutive[index].score - consecutive[index - 1].score)
  if (biggestJump >= 10) facts.push(`The biggest score jump between back-to-back songs was ${biggestJump} points.`)
  const tightest = standings.length >= 4 ? standings[0].score - standings[2].score : Infinity
  if (tightest >= 2 && tightest <= 5) facts.push(`Just ${tightest} points covered the whole podium.`)
  return { standings, encore, facts: [...new Set(facts)] }
}

module.exports = { afterPartyResults }
