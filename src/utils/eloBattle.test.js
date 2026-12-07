import { describe, expect, it } from 'vitest'
import {
  INITIAL_ELO,
  applyMatch,
  createBattleState,
  getSortedRankings,
  pickNextPair,
  undoLastMatch,
} from './eloBattle.js'

const sampleTracks = [
  { id: 1, discNumber: 1, trackNumber: 1, title: 'Song A' },
  { id: 2, discNumber: 1, trackNumber: 2, title: 'Song B' },
  { id: 3, discNumber: 1, trackNumber: 3, title: 'Song C' },
  { id: 4, discNumber: 1, trackNumber: 4, title: 'Song D' },
]

describe('Elo Battle Engine', () => {
  it('starts all songs at 1000 Elo, updates scores on matches, and supports undo', () => {
    let state = createBattleState(sampleTracks)
    expect(state.entries.every((e) => e.elo === INITIAL_ELO)).toBe(true)

    applyMatch(state, 1, 2)
    const rankings = getSortedRankings(state)
    expect(rankings[0].trackId).toBe(1)
    expect(rankings[0].elo).toBeGreaterThan(INITIAL_ELO)
    expect(rankings[rankings.length - 1].trackId).toBe(2)
    expect(rankings[rankings.length - 1].elo).toBeLessThan(INITIAL_ELO)

    state = undoLastMatch(state)
    expect(state.history).toHaveLength(0)
    expect(state.entries.every((e) => e.elo === INITIAL_ELO)).toBe(true)
  })

  it('pairs songs with the most similar Elo scores', () => {
    const state = createBattleState(sampleTracks)
    // Give everyone 2 games so we are past the initial entry phase
    applyMatch(state, 1, 4) // 1: 1016, 4: 984
    applyMatch(state, 2, 3) // 2: 1016, 3: 984
    applyMatch(state, 1, 3) // 1: ~1030, 3: ~970
    applyMatch(state, 2, 4) // 2: ~1030, 4: ~970

    // Closest unplayed Elo pairs are (1, 2) both ~1030 and (3, 4) both ~970
    const [a, b] = pickNextPair(state)
    const ids = [a.trackId, b.trackId].sort((x, y) => x - y)
    expect([
      [1, 2],
      [3, 4],
    ]).toContainEqual(ids)
  })
})
