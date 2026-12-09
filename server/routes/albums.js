import { Router } from 'express'
import { compareAlbumsForShelf, computeAlbumRatingStats } from '../services/ratings.js'

function formatAlbumRow(row, stats) {
  return {
    id: row.id,
    externalId: row.external_id,
    title: row.title,
    artist: row.artist,
    releaseYear: row.release_year,
    coverUrl: row.cover_url,
    inQueue: Boolean(row.in_queue),
    createdAt: row.created_at,
    averageRating: stats.averageRating,
    ratedCount: stats.ratedCount,
    trackCount: stats.trackCount,
    countedTracks: stats.countedTracks,
  }
}

function formatTrackRow(row) {
  return {
    id: row.id,
    albumId: row.album_id,
    discNumber: row.disc_number,
    trackNumber: row.track_number,
    title: row.title,
    durationMs: row.duration_ms,
    rating: row.rating,
    rankOrder: row.rank_order ?? null,
    isInterlude: Boolean(row.is_interlude),
  }
}

export function createAlbumsRouter({ db, itunes }) {
  const router = Router()

  function getAllAlbumsWithStats() {
    const albumRows = db
      .prepare(
        `SELECT id, external_id, title, artist, release_year, cover_url, in_queue, created_at
         FROM albums`
      )
      .all()

    const allTrackRows = db
      .prepare(
        `SELECT id, album_id, disc_number, track_number, title, duration_ms, rating, rank_order, is_interlude
         FROM tracks`
      )
      .all()

    const tracksByAlbum = new Map()
    for (const row of allTrackRows) {
      const formatted = formatTrackRow(row)
      if (!tracksByAlbum.has(formatted.albumId)) {
        tracksByAlbum.set(formatted.albumId, [])
      }
      tracksByAlbum.get(formatted.albumId).push(formatted)
    }

    return albumRows
      .map((row) => {
        const stats = computeAlbumRatingStats(tracksByAlbum.get(row.id) || [])
        return formatAlbumRow(row, stats)
      })
      .sort(compareAlbumsForShelf)
  }

  function getAlbumSummary(albumId) {
    const albumRow = db
      .prepare(
        `SELECT id, external_id, title, artist, release_year, cover_url, in_queue, created_at
         FROM albums WHERE id = ?`
      )
      .get(albumId)
    if (!albumRow) return null

    const trackRows = db
      .prepare(
        `SELECT id, album_id, disc_number, track_number, title, duration_ms, rating, rank_order, is_interlude
         FROM tracks
         WHERE album_id = ?
         ORDER BY disc_number ASC, track_number ASC, id ASC`
      )
      .all(albumId)
      .map(formatTrackRow)

    const stats = computeAlbumRatingStats(trackRows)
    return {
      summary: formatAlbumRow(albumRow, stats),
      tracks: trackRows,
    }
  }

  function getAlbumWithTracks(albumId) {
    const data = getAlbumSummary(albumId)
    if (!data) return null

    const battleRows = db
      .prepare(
        `SELECT track_id, elo, wins, losses, rank_position, completed_at
         FROM battle_results
         WHERE album_id = ?
         ORDER BY rank_position ASC`
      )
      .all(albumId)

    const battleRanking =
      battleRows.length > 0
        ? {
            completedAt: battleRows[0].completed_at,
            entries: battleRows.map((r) => ({
              trackId: r.track_id,
              elo: r.elo,
              wins: r.wins,
              losses: r.losses,
              rankPosition: r.rank_position,
            })),
          }
        : null

    return {
      ...data.summary,
      tracks: data.tracks,
      battleRanking,
    }
  }

  // List all albums sorted by top-12 rating DESC, artist ASC, unranked last
  router.get('/albums', (_req, res) => {
    res.json({ albums: getAllAlbumsWithStats() })
  })

  // Get single album + tracklist
  router.get('/albums/:id', (req, res) => {
    const albumId = Number.parseInt(req.params.id, 10)
    if (Number.isNaN(albumId)) {
      return res.status(400).json({ error: 'Invalid album id' })
    }

    const album = getAlbumWithTracks(albumId)
    if (!album) {
      return res.status(404).json({ error: 'Album not found' })
    }

    res.json({ album })
  })

  // Add album from iTunes collectionId (or manual fallback)
  router.post('/albums', async (req, res) => {
    try {
      const { collectionId, title, artist, releaseYear, coverUrl, tracks, inQueue } = req.body || {}
      const inQueueFlag = inQueue ? 1 : 0

      let albumData

      if (collectionId) {
        const existing = db
          .prepare('SELECT id FROM albums WHERE external_id = ?')
          .get(String(collectionId))

        if (existing) {
          return res.status(409).json({
            error: 'This album is already in your collection.',
            albumId: existing.id,
          })
        }

        const fetched = await itunes.lookupAlbum(String(collectionId))
        if (!fetched) {
          return res.status(404).json({ error: 'Album not found in music catalog.' })
        }

        albumData = {
          externalId: fetched.collectionId,
          title: fetched.title,
          artist: fetched.artist,
          releaseYear: fetched.releaseYear,
          coverUrl: fetched.coverUrl,
          tracks: fetched.tracks,
        }
      } else {
        const cleanTitle = String(title || '').trim()
        const cleanArtist = String(artist || '').trim()
        if (!cleanTitle || !cleanArtist) {
          return res.status(400).json({ error: 'Album title and artist are required.' })
        }

        const cleanTracks = Array.isArray(tracks)
          ? tracks
              .map((t, idx) => ({
                discNumber: 1,
                trackNumber: idx + 1,
                title: String(typeof t === 'string' ? t : t?.title || '').trim(),
                durationMs: null,
              }))
              .filter((t) => t.title.length > 0)
          : []

        albumData = {
          externalId: null,
          title: cleanTitle,
          artist: cleanArtist,
          releaseYear: releaseYear ? Number.parseInt(releaseYear, 10) || null : null,
          coverUrl: coverUrl ? String(coverUrl).trim() : null,
          tracks: cleanTracks,
        }
      }

      const insertAlbum = db.prepare(`
        INSERT INTO albums (external_id, title, artist, release_year, cover_url, in_queue)
        VALUES (?, ?, ?, ?, ?, ?)
      `)

      const insertTrack = db.prepare(`
        INSERT INTO tracks (album_id, disc_number, track_number, title, duration_ms, rating)
        VALUES (?, ?, ?, ?, ?, NULL)
      `)

      const insertTx = db.transaction((data) => {
        const result = insertAlbum.run(
          data.externalId,
          data.title,
          data.artist,
          data.releaseYear,
          data.coverUrl,
          inQueueFlag
        )
        const newAlbumId = Number(result.lastInsertRowid)

        for (const track of data.tracks) {
          insertTrack.run(
            newAlbumId,
            track.discNumber || 1,
            track.trackNumber,
            track.title,
            track.durationMs ?? null
          )
        }

        return newAlbumId
      })

      const createdId = insertTx(albumData)
      const createdAlbum = getAlbumWithTracks(createdId)
      res.status(201).json({ album: createdAlbum })
    } catch (err) {
      console.error('Create album error:', err)
      res.status(502).json({ error: 'Could not add album right now. Please try again.' })
    }
  })

  // Delete an album
  router.delete('/albums/:id', (req, res) => {
    const albumId = Number.parseInt(req.params.id, 10)
    if (Number.isNaN(albumId)) {
      return res.status(400).json({ error: 'Invalid album id' })
    }

    const result = db.prepare('DELETE FROM albums WHERE id = ?').run(albumId)
    if (result.changes === 0) {
      return res.status(404).json({ error: 'Album not found' })
    }

    res.status(204).end()
  })

  // Rate or clear rating on a track
  router.patch('/tracks/:id/rating', (req, res) => {
    const trackId = Number.parseInt(req.params.id, 10)
    if (Number.isNaN(trackId)) {
      return res.status(400).json({ error: 'Invalid track id' })
    }

    const { rating } = req.body || {}
    if (
      rating !== null &&
      (typeof rating !== 'number' ||
        !Number.isFinite(rating) ||
        rating < 0.5 ||
        rating > 5 ||
        !Number.isInteger(rating * 2))
    ) {
      return res
        .status(400)
        .json({ error: 'Rating must be between 0.5 and 5 in 0.5 increments, or null.' })
    }

    const existingTrack = db
      .prepare('SELECT id, album_id FROM tracks WHERE id = ?')
      .get(trackId)

    if (!existingTrack) {
      return res.status(404).json({ error: 'Track not found' })
    }

    db.prepare('UPDATE tracks SET rating = ?, rank_order = NULL WHERE id = ?').run(rating, trackId)

    // Rating a song automatically moves the album out of the listening queue
    if (rating !== null) {
      db.prepare('UPDATE albums SET in_queue = 0 WHERE id = ?').run(existingTrack.album_id)
    }

    const updatedTrack = db
      .prepare(
        'SELECT id, album_id, disc_number, track_number, title, duration_ms, rating, rank_order, is_interlude FROM tracks WHERE id = ?'
      )
      .get(trackId)

    const { summary } = getAlbumSummary(existingTrack.album_id)

    res.json({
      track: formatTrackRow(updatedTrack),
      albumSummary: summary,
    })
  })

  // Toggle whether a track is an interlude/skit/intro/outro (excluded from album rating)
  router.patch('/tracks/:id/interlude', (req, res) => {
    const trackId = Number.parseInt(req.params.id, 10)
    if (Number.isNaN(trackId)) {
      return res.status(400).json({ error: 'Invalid track id' })
    }

    const { isInterlude } = req.body || {}
    if (typeof isInterlude !== 'boolean') {
      return res.status(400).json({ error: 'isInterlude must be a boolean.' })
    }

    const existingTrack = db
      .prepare('SELECT id, album_id FROM tracks WHERE id = ?')
      .get(trackId)

    if (!existingTrack) {
      return res.status(404).json({ error: 'Track not found' })
    }

    db.prepare('UPDATE tracks SET is_interlude = ? WHERE id = ?').run(isInterlude ? 1 : 0, trackId)

    const updatedTrack = db
      .prepare(
        'SELECT id, album_id, disc_number, track_number, title, duration_ms, rating, rank_order, is_interlude FROM tracks WHERE id = ?'
      )
      .get(trackId)

    const { summary } = getAlbumSummary(existingTrack.album_id)

    res.json({
      track: formatTrackRow(updatedTrack),
      albumSummary: summary,
    })
  })

  // Save custom tie-breaker order for tracks sharing the same rating
  router.patch('/albums/:id/track-order', (req, res) => {
    const albumId = Number.parseInt(req.params.id, 10)
    if (Number.isNaN(albumId)) {
      return res.status(400).json({ error: 'Invalid album id' })
    }

    const { trackIds } = req.body || {}
    if (!Array.isArray(trackIds) || trackIds.length === 0) {
      return res.status(400).json({ error: 'trackIds must be a non-empty array.' })
    }

    const parsedIds = trackIds.map((id) => Number.parseInt(id, 10))
    if (parsedIds.some((id) => Number.isNaN(id))) {
      return res.status(400).json({ error: 'All trackIds must be valid integers.' })
    }

    const placeholders = parsedIds.map(() => '?').join(', ')
    const rows = db
      .prepare(`SELECT id, album_id, rating FROM tracks WHERE id IN (${placeholders})`)
      .all(...parsedIds)

    if (rows.length !== parsedIds.length || rows.some((r) => r.album_id !== albumId)) {
      return res.status(400).json({ error: 'All tracks must belong to this album.' })
    }

    const ratings = new Set(rows.map((r) => r.rating))
    if (ratings.size !== 1 || ratings.has(null)) {
      return res.status(400).json({ error: 'Reordered tracks must share the same rating.' })
    }

    const updateOrder = db.prepare('UPDATE tracks SET rank_order = ? WHERE id = ?')
    const saveTx = db.transaction((ids) => {
      ids.forEach((id, idx) => {
        updateOrder.run(idx, id)
      })
    })
    saveTx(parsedIds)

    const album = getAlbumWithTracks(albumId)
    res.json({ album })
  })

  // Save completed Elo song battle ranking (independent of 1-5 track ratings)
  router.put('/albums/:id/battle', (req, res) => {
    const albumId = Number.parseInt(req.params.id, 10)
    if (Number.isNaN(albumId)) {
      return res.status(400).json({ error: 'Invalid album id' })
    }

    const albumExists = db.prepare('SELECT id FROM albums WHERE id = ?').get(albumId)
    if (!albumExists) {
      return res.status(404).json({ error: 'Album not found' })
    }

    const { entries } = req.body || {}
    if (!Array.isArray(entries) || entries.length < 2) {
      return res.status(400).json({ error: 'Battle results must include at least 2 tracks.' })
    }

    const validTrackRows = db
      .prepare('SELECT id FROM tracks WHERE album_id = ?')
      .all(albumId)
    const validTrackIds = new Set(validTrackRows.map((r) => r.id))

    const normalized = []
    const seen = new Set()
    for (let i = 0; i < entries.length; i++) {
      const entry = entries[i]
      const trackId = Number.parseInt(entry?.trackId, 10)
      const elo = Math.round(Number(entry?.elo))
      const wins = Math.max(0, Number.parseInt(entry?.wins ?? 0, 10) || 0)
      const losses = Math.max(0, Number.parseInt(entry?.losses ?? 0, 10) || 0)

      if (
        Number.isNaN(trackId) ||
        !validTrackIds.has(trackId) ||
        seen.has(trackId) ||
        Number.isNaN(elo)
      ) {
        return res.status(400).json({ error: 'Invalid battle result entries.' })
      }

      seen.add(trackId)
      normalized.push({
        trackId,
        elo,
        wins,
        losses,
        rankPosition: i + 1,
      })
    }

    const deleteOld = db.prepare('DELETE FROM battle_results WHERE album_id = ?')
    const insertEntry = db.prepare(`
      INSERT INTO battle_results (album_id, track_id, elo, wins, losses, rank_position)
      VALUES (?, ?, ?, ?, ?, ?)
    `)

    const saveTx = db.transaction((items) => {
      deleteOld.run(albumId)
      for (const item of items) {
        insertEntry.run(
          albumId,
          item.trackId,
          item.elo,
          item.wins,
          item.losses,
          item.rankPosition
        )
      }
    })
    saveTx(normalized)

    const album = getAlbumWithTracks(albumId)
    res.json({ album })
  })

  // Move album into or out of the listening queue
  router.patch('/albums/:id/queue', (req, res) => {
    const albumId = Number.parseInt(req.params.id, 10)
    if (Number.isNaN(albumId)) {
      return res.status(400).json({ error: 'Invalid album id' })
    }

    const { inQueue } = req.body || {}
    if (typeof inQueue !== 'boolean') {
      return res.status(400).json({ error: 'inQueue must be a boolean.' })
    }

    const result = db
      .prepare('UPDATE albums SET in_queue = ? WHERE id = ?')
      .run(inQueue ? 1 : 0, albumId)

    if (result.changes === 0) {
      return res.status(404).json({ error: 'Album not found' })
    }

    const album = getAlbumWithTracks(albumId)
    res.json({ album })
  })

  function localDateString(date = new Date()) {
    const y = date.getFullYear()
    const m = String(date.getMonth() + 1).padStart(2, '0')
    const d = String(date.getDate()).padStart(2, '0')
    return `${y}-${m}-${d}`
  }

  function pickRandomId(rows, excludeId = null) {
    if (rows.length === 0) return null
    const candidates =
      excludeId !== null && rows.length > 1
        ? rows.filter((r) => r.id !== excludeId)
        : rows
    const chosen = candidates[Math.floor(Math.random() * candidates.length)]
    return chosen ? chosen.id : null
  }

  function resolveDailyChoice(dateKey, { reroll = false } = {}) {
    const allAlbums = getAllAlbumsWithStats()

    const byId = new Map(allAlbums.map((a) => [a.id, a]))
    const revisitPool = allAlbums.filter((a) => !a.inQueue)
    const queuePool = allAlbums.filter((a) => a.inQueue && a.averageRating === null)

    const existing = db
      .prepare('SELECT pick_date, revisit_album_id, queue_album_id FROM daily_picks WHERE pick_date = ?')
      .get(dateKey)

    const revisitValid =
      existing?.revisit_album_id &&
      revisitPool.some((a) => a.id === existing.revisit_album_id)
    const queueValid =
      existing?.queue_album_id &&
      queuePool.some((a) => a.id === existing.queue_album_id)

    let revisitId = revisitValid ? existing.revisit_album_id : null
    let queueId = queueValid ? existing.queue_album_id : null

    if (reroll || !revisitValid) {
      revisitId = pickRandomId(revisitPool, reroll ? revisitId : null)
    }
    if (reroll || !queueValid) {
      queueId = pickRandomId(queuePool, reroll ? queueId : null)
    }

    db.prepare(
      `INSERT INTO daily_picks (pick_date, revisit_album_id, queue_album_id)
       VALUES (?, ?, ?)
       ON CONFLICT(pick_date) DO UPDATE SET
         revisit_album_id = excluded.revisit_album_id,
         queue_album_id = excluded.queue_album_id`
    ).run(dateKey, revisitId, queueId)

    return {
      date: dateKey,
      revisit: revisitId ? byId.get(revisitId) || null : null,
      queue: queueId ? byId.get(queueId) || null : null,
    }
  }

  // Get today's two random picks (1 revisit + 1 from queue), persisted for the day
  router.get('/daily-choice', (req, res) => {
    const requestedDate = typeof req.query.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.date)
      ? req.query.date
      : localDateString()

    res.json(resolveDailyChoice(requestedDate, { reroll: false }))
  })

  // Re-roll today's choice (persists the new pick for today)
  router.post('/daily-choice/reroll', (req, res) => {
    const requestedDate = typeof req.body?.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.body.date)
      ? req.body.date
      : localDateString()

    res.json(resolveDailyChoice(requestedDate, { reroll: true }))
  })

  return router
}
