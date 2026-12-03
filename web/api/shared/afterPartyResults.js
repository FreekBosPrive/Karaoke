'use strict'

const singerKey = ({ singerDeviceId, singerName }) => JSON.stringify([singerDeviceId || '', singerName.normalize('NFC').trim().toLowerCase()])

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
  const consecutive = [...completed].reverse()
  for (const entry of consecutive) {
    const key = singerKey(entry)
    if (!first.has(key)) first.set(key, entry)
    const tally = counts.get(key) ?? { name: best.get(key).singerName, count: 0, points: 0 }
    tally.count++
    tally.points += entry.score
    counts.set(key, tally)
  }
  const [busiest, runnerUp] = [...counts.values()].sort((left, right) => right.count - left.count)
  if (busiest?.count >= 2 && busiest.count > (runnerUp?.count ?? 0)) facts.push(`${busiest.name} took the mic ${busiest.count} times, more than anyone else.`)
  if (completed.length >= 3) {
    const opener = consecutive[0]
    const closer = consecutive.at(-1)
    facts.push(singerKey(opener) === singerKey(closer)
      ? `${closer.singerName} opened the show and came back for the final song.`
      : `${opener.singerName} opened the show, and ${closer.singerName} got the last word.`)
  }
  if (standings.length > 1 && standings[0].score - standings[1].score === 1)
    facts.push(`${standings[0].singerName} edged out ${standings[1].singerName} by a single point!`)
  const [biggestTotal] = [...counts.values()].sort((left, right) => right.points - left.points)
  if (biggestTotal?.count >= 2 && biggestTotal.points > 0)
    facts.push(`${biggestTotal.name} racked up ${biggestTotal.points.toLocaleString('en-US')} points across ${biggestTotal.count} songs.`)
  for (const [key, top] of best) {
    const earliest = first.get(key)
    if (earliest && earliest.id !== top.id && top.score - earliest.score >= 5) facts.push(`${top.singerName} improved on their first performance by ${top.score - earliest.score} points.`)
  }
  let biggestJump = 0
  let jumpSinger
  for (let index = 1; index < consecutive.length; index++) {
    const jump = consecutive[index].score - consecutive[index - 1].score
    if (jump > biggestJump) {
      biggestJump = jump
      jumpSinger = consecutive[index].singerName
    }
  }
  if (biggestJump >= 10) facts.push(`${jumpSinger} made the biggest leap of the night: ${biggestJump} points above the previous song.`)
  const tightest = standings.length >= 4 ? standings[0].score - standings[2].score : Infinity
  if (tightest >= 2 && tightest <= 5) facts.push(`Just ${tightest} points separated ${standings[0].singerName}, ${standings[1].singerName}, and ${standings[2].singerName} on the podium.`)
  return { standings, encore, facts: [...new Set(facts)] }
}

module.exports = { afterPartyResults }
