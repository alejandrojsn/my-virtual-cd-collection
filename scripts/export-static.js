import { execSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { createDatabase } from '../server/db.js'

const ROOT_DIR = process.cwd()
const OUT_DIR = path.resolve(ROOT_DIR, 'static-site')

console.log('Building static Vue bundle for GitHub Pages...')
execSync('npx vite build', {
  cwd: ROOT_DIR,
  stdio: 'inherit',
  env: {
    ...process.env,
    VITE_STATIC_SITE: 'true',
  },
})

const db = createDatabase()

const albumRows = db
  .prepare(
    `SELECT
       a.id,
       a.external_id,
       a.title,
       a.artist,
       a.release_year,
       a.cover_url,
       a.in_queue,
       a.created_at,
       AVG(t.rating) AS average_rating,
       COUNT(t.rating) AS rated_count,
       COUNT(t.id) AS track_count
     FROM albums a
     LEFT JOIN tracks t ON t.album_id = a.id
     GROUP BY a.id
     ORDER BY
       CASE WHEN AVG(t.rating) IS NULL THEN 1 ELSE 0 END ASC,
       AVG(t.rating) DESC,
       a.artist COLLATE NOCASE ASC,
       a.title COLLATE NOCASE ASC`
  )
  .all()

const getTracks = db.prepare(
  `SELECT id, album_id, disc_number, track_number, title, duration_ms, rating, rank_order
   FROM tracks
   WHERE album_id = ?
   ORDER BY disc_number ASC, track_number ASC, id ASC`
)

const getBattle = db.prepare(
  `SELECT track_id, elo, wins, losses, rank_position, completed_at
   FROM battle_results
   WHERE album_id = ?
   ORDER BY rank_position ASC`
)

const albums = albumRows.map((row) => {
  const tracks = getTracks.all(row.id).map((t) => ({
    id: t.id,
    albumId: t.album_id,
    discNumber: t.disc_number,
    trackNumber: t.track_number,
    title: t.title,
    durationMs: t.duration_ms,
    rating: t.rating,
    rankOrder: t.rank_order ?? null,
  }))

  const battleRows = getBattle.all(row.id)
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
    id: row.id,
    externalId: row.external_id,
    title: row.title,
    artist: row.artist,
    releaseYear: row.release_year,
    coverUrl: row.cover_url,
    inQueue: Boolean(row.in_queue),
    createdAt: row.created_at,
    averageRating: row.average_rating !== null ? Number(Number(row.average_rating).toFixed(2)) : null,
    ratedCount: row.rated_count,
    trackCount: row.track_count,
    tracks,
    battleRanking,
  }
})

db.close()

const snapshot = {
  generatedAt: new Date().toISOString(),
  albums,
}

fs.writeFileSync(path.join(OUT_DIR, 'collection-data.json'), JSON.stringify(snapshot, null, 2))
fs.writeFileSync(path.join(OUT_DIR, '.nojekyll'), '')

console.log(`\nStatic site exported to ${OUT_DIR} (${albums.length} albums).`)
