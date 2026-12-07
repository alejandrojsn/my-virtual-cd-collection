export const INITIAL_ELO = 1000
export const K_FACTOR = 32

export function recommendedMatchCount(trackCount) {
  if (trackCount < 2) return 0
  const maxUniquePairs = (trackCount * (trackCount - 1)) / 2
  return Math.min(Math.ceil(trackCount * 2.5), maxUniquePairs)
}

function pairKey(idA, idB) {
  return idA < idB ? `${idA}:${idB}` : `${idB}:${idA}`
}

export function createBattleState(tracks) {
  const entries = tracks.map((t) => ({
    trackId: t.id,
    title: t.title,
    trackNumber: t.trackNumber,
    discNumber: t.discNumber,
    durationMs: t.durationMs,
    elo: INITIAL_ELO,
    wins: 0,
    losses: 0,
    games: 0,
  }))

  return {
    initialTracks: tracks,
    entries,
    history: [], // [{ winnerId, loserId }]
    playedPairs: new Set(),
    targetMatches: recommendedMatchCount(tracks.length),
  }
}

export function applyMatch(state, winnerId, loserId) {
  const winner = state.entries.find((e) => e.trackId === winnerId)
  const loser = state.entries.find((e) => e.trackId === loserId)
  if (!winner || !loser || winnerId === loserId) return state

  const expectedWinner = 1 / (1 + Math.pow(10, (loser.elo - winner.elo) / 400))
  const delta = Math.max(1, Math.round(K_FACTOR * (1 - expectedWinner)))

  winner.elo += delta
  loser.elo -= delta
  winner.wins += 1
  winner.games += 1
  loser.losses += 1
  loser.games += 1

  state.history.push({ winnerId, loserId })
  state.playedPairs.add(pairKey(winnerId, loserId))

  return state
}

export function undoLastMatch(state) {
  if (state.history.length === 0) return state
  const previousHistory = state.history.slice(0, -1)
  const targetMatches = state.targetMatches
  const rebuilt = createBattleState(state.initialTracks)
  rebuilt.targetMatches = targetMatches
  for (const match of previousHistory) {
    applyMatch(rebuilt, match.winnerId, match.loserId)
  }
  return rebuilt
}

export function pickNextPair(state) {
  const { entries, playedPairs, history } = state
  if (entries.length < 2) return null

  const lastMatch = history[history.length - 1]
  const lastKey = lastMatch ? pairKey(lastMatch.winnerId, lastMatch.loserId) : null

  // Collect all candidate pairs (preferring unplayed pairs)
  const unplayed = []
  const allPairs = []

  for (let i = 0; i < entries.length; i++) {
    for (let j = i + 1; j < entries.length; j++) {
      const a = entries[i]
      const b = entries[j]
      const key = pairKey(a.trackId, b.trackId)
      const pair = {
        a,
        b,
        eloDiff: Math.abs(a.elo - b.elo),
        totalGames: a.games + b.games,
        minPairGames: Math.min(a.games, b.games),
        tieNoise: Math.random(),
      }
      if (key !== lastKey) {
        allPairs.push(pair)
      }
      if (!playedPairs.has(key)) {
        unplayed.push(pair)
      }
    }
  }

  const pool = unplayed.length > 0 ? unplayed : allPairs.length > 0 ? allPairs : [{ a: entries[0], b: entries[1], eloDiff: 0, totalGames: 0, minPairGames: 0, tieNoise: 0 }]

  const globalMinGames = Math.min(...entries.map((e) => e.games))

  pool.sort((p1, p2) => {
    // Early phase: ensure every song enters the battle before others pile up matches
    if (globalMinGames < 2) {
      const p1IncludesMin = p1.minPairGames === globalMinGames ? 0 : 1
      const p2IncludesMin = p2.minPairGames === globalMinGames ? 0 : 1
      if (p1IncludesMin !== p2IncludesMin) return p1IncludesMin - p2IncludesMin
    }

    // Core rule: pick the two songs with the most similar Elo scores
    if (p1.eloDiff !== p2.eloDiff) return p1.eloDiff - p2.eloDiff

    // Secondary: prefer songs with fewer games played so rankings stay balanced
    if (p1.totalGames !== p2.totalGames) return p1.totalGames - p2.totalGames

    return p1.tieNoise - p2.tieNoise
  })

  const best = pool[0]
  // Randomly swap left/right placement so the user doesn't develop a side bias
  return Math.random() < 0.5 ? [best.a, best.b] : [best.b, best.a]
}

export function getSortedRankings(state) {
  return [...state.entries].sort(
    (a, b) =>
      b.elo - a.elo ||
      b.wins - a.wins ||
      a.losses - b.losses ||
      a.discNumber - b.discNumber ||
      a.trackNumber - b.trackNumber
  )
}

export function everyTrackHasPlayed(state) {
  return state.entries.every((e) => e.games > 0)
}
