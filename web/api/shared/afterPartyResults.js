'use strict'

const singerKey = ({ singerDeviceId, singerName }) => JSON.stringify([singerDeviceId || '', singerName.normalize('NFC').trim().toLowerCase()])

function afterPartyResults(state) {
  const completed = (state.history || []).filter(entry => typeof entry.finishedAt === 'string' && Number.isFinite(entry.score) && entry.singerName?.trim())
  const ranked = [...completed].sort((left, right) => right.score - left.score || left.finishedAt.localeCompare(right.finishedAt))
  const performances = ranked.map(({ id, singerName, score, song }) => ({
    id, singerName, score, songTitle: [song?.artist, song?.title].filter(Boolean).join(' — '),
  }))
  const best = new Map()
  for (const entry of ranked) if (!best.has(singerKey(entry))) best.set(singerKey(entry), entry)
  const standings = [...best.values()].map(({ id, singerName, score, song }) => ({ id, singerName, score, songTitle: song?.title || '' }))
  const winner = ranked[0]
  const encore = winner ? completed.filter(entry => singerKey(entry) === singerKey(winner) && /^[a-zA-Z0-9_-]{11}$/.test(entry.song?.youtubeId ?? ''))
    .map(({ id, singerName, song }) => ({ id, singerName, songTitle: song.title, youtubeId: song.youtubeId })) : []
  const facts = []
  const counts = new Map()
  const first = new Map()
  const songCovers = new Map()
  const consecutive = [...completed].reverse()
  let runningStreak = 0
  let previousSinger
  let longestStreak = 0
  let streakSinger
  for (const entry of consecutive) {
    const key = singerKey(entry)
    if (!first.has(key)) first.set(key, entry)
    const tally = counts.get(key) ?? { name: best.get(key).singerName, count: 0, points: 0, low: entry.score, high: entry.score }
    tally.count++
    tally.points += entry.score
    tally.low = Math.min(tally.low, entry.score)
    tally.high = Math.max(tally.high, entry.score)
    counts.set(key, tally)
    runningStreak = previousSinger === key ? runningStreak + 1 : 1
    previousSinger = key
    if (runningStreak > longestStreak) {
      longestStreak = runningStreak
      streakSinger = tally.name
    }
    const songId = entry.song?.youtubeId || entry.songId
    const title = entry.song?.title?.trim()
    if (songId && title) {
      const cover = songCovers.get(songId) ?? { title, singers: new Set() }
      cover.singers.add(key)
      songCovers.set(songId, cover)
    }
  }
  const [busiest, runnerUp] = [...counts.values()].sort((left, right) => right.count - left.count)
  if (busiest?.count >= 2 && busiest.count > (runnerUp?.count ?? 0)) facts.push(`${busiest.name} took the mic ${busiest.count} times — more than anyone else. At this point, just give them a key. 🎤`)
  if (completed.length >= 3) {
    const opener = consecutive[0]
    const closer = consecutive.at(-1)
    facts.push(singerKey(opener) === singerKey(closer)
      ? `${closer.singerName} sang first AND last. Apparently the mic was a round-trip ticket. 🎟️`
      : `${opener.singerName} opened the show. ${closer.singerName} closed it. The mic would like to thank both of its parents. 🎤`)
  }
  if (standings.length > 1 && standings[0].score - standings[1].score === 1)
    facts.push(`${standings[0].singerName} beat ${standings[1].singerName} by ONE point. Even the scoreboard was sweating. 😅`)
  const [biggestTotal] = [...counts.values()].sort((left, right) => right.points - left.points)
  if (biggestTotal?.count >= 2 && biggestTotal.points > 0)
    facts.push(`${biggestTotal.name} banked ${biggestTotal.points.toLocaleString('en-US')} points across ${biggestTotal.count} songs. Unfortunately, the bar does not accept karaoke points. 🍹`)
  for (const [key, top] of best) {
    const earliest = first.get(key)
    if (earliest && earliest.id !== top.id && top.score - earliest.score >= 5) facts.push(`${top.singerName} beat their first score by ${top.score - earliest.score} points. The first song was clearly the soundcheck. 🔊`)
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
  if (biggestJump >= 10) facts.push(`${jumpSinger} scored ${biggestJump} points more than the previous song — the biggest jump all night. The scoreboard needed a seatbelt. 🚀`)
  const tightest = standings.length >= 4 ? standings[0].score - standings[2].score : Infinity
  if (tightest >= 2 && tightest <= 5) facts.push(`Only ${tightest} points covered the whole podium: ${standings[0].singerName}, ${standings[1].singerName}, and ${standings[2].singerName}. That's less breathing room than a group selfie. 📸`)
  if (standings.length >= 3 && winner.score > 0) {
    if (winner.score > standings[1].score) {
      if (counts.get(singerKey(winner)).count === 1) facts.push(`${winner.singerName} sang exactly one song and won. Came in, took the crown, left the mic on read. 👑`)
      if (consecutive[0].id === winner.id && ranked[1].score < winner.score) facts.push(`${winner.singerName} set the winning score on the very first song. Everyone else spent the night trying to evict them. 🏠`)
    } else {
      const tied = standings.filter(entry => entry.score === winner.score)
      const names = tied.slice(0, 2).map(entry => entry.singerName).join(' and ')
      const others = tied.length > 2 ? ` (plus ${tied.length - 2} more)` : ''
      facts.push(`${names}${others} hit the same top score: ${winner.score}. Someone order a wider crown. 👑`)
    }
  }
  if (longestStreak >= 2) facts.push(`${streakSinger} sang ${longestStreak} songs back to back. Somewhere around song two, this became a residency. 🎤`)
  const [mostCovered] = [...songCovers.values()].sort((left, right) => right.singers.size - left.singers.size)
  if (mostCovered?.singers.size >= 2) facts.push(`“${mostCovered.title}” got ${mostCovered.singers.size} different singers. The song is now accepting applications for a fan club. 🎶`)
  const [steadiest, nextSteadiest] = [...counts.values()].filter(tally => tally.count >= 3 && tally.low > 0)
    .map(tally => ({ ...tally, spread: tally.high - tally.low })).sort((left, right) => left.spread - right.spread)
  if (steadiest?.spread <= 3 && steadiest.spread < (nextSteadiest?.spread ?? Infinity)) {
    const difference = steadiest.spread === 0 ? 'the same score every time' : `within ${steadiest.spread} ${steadiest.spread === 1 ? 'point' : 'points'} of each other`
    facts.push(`${steadiest.name} sang ${steadiest.count} times and scored ${difference}. The scoreboard suspected copy and paste. 🎯`)
  }
  return { performances, standings, encore, facts: [...new Set(facts)] }
}

module.exports = { afterPartyResults }
