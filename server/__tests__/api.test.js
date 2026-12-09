import { describe, expect, it, beforeEach, afterEach } from 'vitest'
import request from 'supertest'
import { createDatabase } from '../db.js'
import { createApp } from '../app.js'

function createMockItunes() {
  const catalog = {
    '1498121188': {
      collectionId: '1498121188',
      title: 'The New Abnormal',
      artist: 'The Strokes',
      releaseYear: 2020,
      coverUrl: 'https://example.com/new-abnormal-600x600bb.jpg',
      tracks: [
        { discNumber: 1, trackNumber: 1, title: 'The Adults Are Talking', durationMs: 309000 },
        { discNumber: 1, trackNumber: 2, title: 'Selfless', durationMs: 222000 },
        { discNumber: 1, trackNumber: 3, title: 'Ode to the Mets', durationMs: 351000 },
      ],
    },
    '1109714933': {
      collectionId: '1109714933',
      title: 'In Rainbows',
      artist: 'Radiohead',
      releaseYear: 2007,
      coverUrl: 'https://example.com/in-rainbows-600x600bb.jpg',
      tracks: [
        { discNumber: 1, trackNumber: 1, title: '15 Step', durationMs: 237000 },
        { discNumber: 1, trackNumber: 2, title: 'Weird Fishes/Arpeggi', durationMs: 318000 },
      ],
    },
  }

  return {
    async searchAlbums(q) {
      return Object.values(catalog)
        .filter((a) => a.title.toLowerCase().includes(q.toLowerCase()))
        .map((a) => ({
          collectionId: a.collectionId,
          title: a.title,
          artist: a.artist,
          releaseYear: a.releaseYear,
          coverUrl: a.coverUrl,
          trackCount: a.tracks.length,
        }))
    },
    async lookupAlbum(id) {
      return catalog[id] || null
    },
  }
}

describe('CD Shelf API', () => {
  let db
  let app

  beforeEach(() => {
    db = createDatabase(':memory:')
    app = createApp({ db, itunes: createMockItunes() })
  })

  afterEach(() => {
    db.close()
  })

  it('adds an album unranked, rates songs, computes average, and sorts shelf', async () => {
    // 1. Add The New Abnormal
    const createRes1 = await request(app)
      .post('/api/albums')
      .send({ collectionId: '1498121188' })
      .expect(201)

    const strokes = createRes1.body.album
    expect(strokes.title).toBe('The New Abnormal')
    expect(strokes.averageRating).toBeNull()
    expect(strokes.tracks).toHaveLength(3)

    // Duplicate add is rejected with 409
    await request(app)
      .post('/api/albums')
      .send({ collectionId: '1498121188' })
      .expect(409)

    // Search marks alreadyAdded = true
    const searchRes = await request(app)
      .get('/api/search?q=abnormal')
      .expect(200)
    expect(searchRes.body.results[0].alreadyAdded).toBe(true)

    // 2. Add In Rainbows (leaves it unranked initially)
    const createRes2 = await request(app)
      .post('/api/albums')
      .send({ collectionId: '1109714933' })
      .expect(201)
    const radiohead = createRes2.body.album

    // 3. Rate 2 of 3 tracks on The New Abnormal (5 and 4 -> avg 4.5)
    await request(app)
      .patch(`/api/tracks/${strokes.tracks[0].id}/rating`)
      .send({ rating: 5 })
      .expect(200)

    const rateRes = await request(app)
      .patch(`/api/tracks/${strokes.tracks[1].id}/rating`)
      .send({ rating: 4 })
      .expect(200)

    expect(rateRes.body.albumSummary.averageRating).toBe(4.5)
    expect(rateRes.body.albumSummary.ratedCount).toBe(2)

    // Reject invalid ratings
    await request(app)
      .patch(`/api/tracks/${strokes.tracks[2].id}/rating`)
      .send({ rating: 6 })
      .expect(400)

    // 4. Rate 1 track on In Rainbows (5 -> avg 5)
    await request(app)
      .patch(`/api/tracks/${radiohead.tracks[0].id}/rating`)
      .send({ rating: 5 })
      .expect(200)

    // 5. Shelf lists In Rainbows (5.0) before The New Abnormal (4.5)
    const listRes = await request(app).get('/api/albums').expect(200)
    expect(listRes.body.albums.map((a) => a.title)).toEqual([
      'In Rainbows',
      'The New Abnormal',
    ])

    // 6. Clearing rating on In Rainbows moves it back to unranked (last)
    await request(app)
      .patch(`/api/tracks/${radiohead.tracks[0].id}/rating`)
      .send({ rating: null })
      .expect(200)

    const listAfterClear = await request(app).get('/api/albums').expect(200)
    expect(listAfterClear.body.albums.map((a) => a.title)).toEqual([
      'The New Abnormal',
      'In Rainbows',
    ])
    expect(listAfterClear.body.albums[1].averageRating).toBeNull()

    // 7. Delete album cascades tracks
    await request(app).delete(`/api/albums/${strokes.id}`).expect(204)
    await request(app).get(`/api/albums/${strokes.id}`).expect(404)
  })

  it('persists custom tie-breaker order within the same rating and rejects mixed ratings', async () => {
    const createRes = await request(app)
      .post('/api/albums')
      .send({ collectionId: '1498121188' })
      .expect(201)

    const album = createRes.body.album
    const [adults, selfless, ode] = album.tracks

    // Rate adults=5, ode=5, selfless=4
    await request(app).patch(`/api/tracks/${adults.id}/rating`).send({ rating: 5 }).expect(200)
    await request(app).patch(`/api/tracks/${ode.id}/rating`).send({ rating: 5 }).expect(200)
    await request(app).patch(`/api/tracks/${selfless.id}/rating`).send({ rating: 4 }).expect(200)

    // Reorder the 5-star tier: Ode before Adults
    const reorderRes = await request(app)
      .patch(`/api/albums/${album.id}/track-order`)
      .send({ trackIds: [ode.id, adults.id] })
      .expect(200)

    const tracksById = new Map(reorderRes.body.album.tracks.map((t) => [t.id, t]))
    expect(tracksById.get(ode.id).rankOrder).toBe(0)
    expect(tracksById.get(adults.id).rankOrder).toBe(1)

    // Reject reordering across different ratings
    await request(app)
      .patch(`/api/albums/${album.id}/track-order`)
      .send({ trackIds: [ode.id, selfless.id] })
      .expect(400)
  })

  it('saves and returns Elo battle results without altering 1-5 track ratings', async () => {
    const createRes = await request(app)
      .post('/api/albums')
      .send({ collectionId: '1498121188' })
      .expect(201)

    const album = createRes.body.album
    const [adults, selfless, ode] = album.tracks

    expect(album.battleRanking).toBeNull()

    const saveRes = await request(app)
      .put(`/api/albums/${album.id}/battle`)
      .send({
        entries: [
          { trackId: ode.id, elo: 1032, wins: 2, losses: 0 },
          { trackId: adults.id, elo: 1000, wins: 1, losses: 1 },
          { trackId: selfless.id, elo: 968, wins: 0, losses: 2 },
        ],
      })
      .expect(200)

    const saved = saveRes.body.album
    expect(saved.averageRating).toBeNull()
    expect(saved.tracks.every((t) => t.rating === null)).toBe(true)
    expect(saved.battleRanking.entries.map((e) => e.trackId)).toEqual([
      ode.id,
      adults.id,
      selfless.id,
    ])
    expect(saved.battleRanking.entries[0].elo).toBe(1032)
    expect(saved.battleRanking.entries[0].rankPosition).toBe(1)

    // Persists on subsequent GET
    const getRes = await request(app).get(`/api/albums/${album.id}`).expect(200)
    expect(getRes.body.album.battleRanking.entries).toHaveLength(3)
  })

  it('supports adding albums to In Queue, toggling queue, and auto-leaving queue on rating', async () => {
    const createRes = await request(app)
      .post('/api/albums')
      .send({ collectionId: '1109714933', inQueue: true })
      .expect(201)

    const album = createRes.body.album
    expect(album.inQueue).toBe(true)

    // Move out of queue manually
    const unqueueRes = await request(app)
      .patch(`/api/albums/${album.id}/queue`)
      .send({ inQueue: false })
      .expect(200)
    expect(unqueueRes.body.album.inQueue).toBe(false)

    // Move back into queue
    const requeueRes = await request(app)
      .patch(`/api/albums/${album.id}/queue`)
      .send({ inQueue: true })
      .expect(200)
    expect(requeueRes.body.album.inQueue).toBe(true)

    // Rating any song automatically moves it out of queue
    const rateRes = await request(app)
      .patch(`/api/tracks/${album.tracks[0].id}/rating`)
      .send({ rating: 5 })
      .expect(200)
    expect(rateRes.body.albumSummary.inQueue).toBe(false)
    expect(rateRes.body.albumSummary.averageRating).toBe(5)
  })

  it("picks and persists Today's Choice (one revisit and one from queue) for the day", async () => {
    // Add one album to collection (unranked) and one to queue
    const revisitRes = await request(app)
      .post('/api/albums')
      .send({ collectionId: '1498121188', inQueue: false })
      .expect(201)
    const queueRes = await request(app)
      .post('/api/albums')
      .send({ collectionId: '1109714933', inQueue: true })
      .expect(201)

    const first = await request(app)
      .get('/api/daily-choice?date=2026-12-06')
      .expect(200)

    expect(first.body.date).toBe('2026-12-06')
    expect(first.body.revisit.id).toBe(revisitRes.body.album.id)
    expect(first.body.queue.id).toBe(queueRes.body.album.id)

    // Same date returns identical persisted picks
    const second = await request(app)
      .get('/api/daily-choice?date=2026-12-06')
      .expect(200)
    expect(second.body.revisit.id).toBe(first.body.revisit.id)
    expect(second.body.queue.id).toBe(first.body.queue.id)
  })

  it('caps album rating to top 12 songs and excludes interludes', async () => {
    // Create a 15-track manual album
    const trackNames = Array.from({ length: 15 }, (_, i) => `Song ${i + 1}`)
    const createRes = await request(app)
      .post('/api/albums')
      .send({ title: 'Long Album', artist: 'Test Artist', tracks: trackNames })
      .expect(201)

    const tracks = createRes.body.album.tracks
    // Rate first 12 tracks as 5, last 3 tracks as 2
    for (let i = 0; i < 12; i++) {
      await request(app).patch(`/api/tracks/${tracks[i].id}/rating`).send({ rating: 5 }).expect(200)
    }
    let lastSummary
    for (let i = 12; i < 15; i++) {
      const r = await request(app)
        .patch(`/api/tracks/${tracks[i].id}/rating`)
        .send({ rating: 2 })
        .expect(200)
      lastSummary = r.body.albumSummary
    }

    // Top 12 are all 5s -> average must be 5.00, not dragged down by tracks 13-15
    expect(lastSummary.averageRating).toBe(5)
    expect(lastSummary.ratedCount).toBe(15)
    expect(lastSummary.countedTracks).toBe(12)

    // Marking one of the 5-star tracks as an interlude excludes it, so one 2-star track enters top 12
    const interludeRes = await request(app)
      .patch(`/api/tracks/${tracks[0].id}/interlude`)
      .send({ isInterlude: true })
      .expect(200)

    expect(interludeRes.body.track.isInterlude).toBe(true)
    expect(interludeRes.body.albumSummary.trackCount).toBe(14)
    expect(interludeRes.body.albumSummary.ratedCount).toBe(14)
    // (11*5 + 1*2) / 12 = 57 / 12 = 4.75
    expect(interludeRes.body.albumSummary.averageRating).toBe(4.75)
  })

  it('supports 0.5 rating increments from 0.5 to 5 and rejects invalid increments', async () => {
    const createRes = await request(app)
      .post('/api/albums')
      .send({ collectionId: '1498121188' })
      .expect(201)

    const [t1, t2, t3] = createRes.body.album.tracks

    const r1 = await request(app)
      .patch(`/api/tracks/${t1.id}/rating`)
      .send({ rating: 4.5 })
      .expect(200)
    expect(r1.body.track.rating).toBe(4.5)
    expect(r1.body.albumSummary.averageRating).toBe(4.5)

    const r2 = await request(app)
      .patch(`/api/tracks/${t2.id}/rating`)
      .send({ rating: 0.5 })
      .expect(200)
    expect(r2.body.track.rating).toBe(0.5)
    // (4.5 + 0.5) / 2 = 2.5
    expect(r2.body.albumSummary.averageRating).toBe(2.5)

    // Reordering tracks sharing a 0.5-increment rating works
    await request(app).patch(`/api/tracks/${t3.id}/rating`).send({ rating: 4.5 }).expect(200)
    const reorderRes = await request(app)
      .patch(`/api/albums/${createRes.body.album.id}/track-order`)
      .send({ trackIds: [t3.id, t1.id] })
      .expect(200)
    const byId = new Map(reorderRes.body.album.tracks.map((t) => [t.id, t]))
    expect(byId.get(t3.id).rankOrder).toBe(0)
    expect(byId.get(t1.id).rankOrder).toBe(1)

    // Invalid values rejected
    for (const bad of [0, -0.5, 4.3, 5.5, '4.5']) {
      await request(app)
        .patch(`/api/tracks/${t1.id}/rating`)
        .send({ rating: bad })
        .expect(400)
    }
  })
})
