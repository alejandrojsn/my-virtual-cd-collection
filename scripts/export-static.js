import { execSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { createDatabase } from '../server/db.js'
import { compareAlbumsForShelf, computeAlbumRatingStats } from '../server/services/ratings.js'
import { generateOgImage } from './generate-og-image.js'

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
    `SELECT id, external_id, title, artist, release_year, cover_url, in_queue, created_at
     FROM albums`
  )
  .all()

const getTracks = db.prepare(
  `SELECT id, album_id, disc_number, track_number, title, duration_ms, rating, rank_order, is_interlude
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

const albums = albumRows
  .map((row) => {
    const tracks = getTracks.all(row.id).map((t) => ({
      id: t.id,
      albumId: t.album_id,
      discNumber: t.disc_number,
      trackNumber: t.track_number,
      title: t.title,
      durationMs: t.duration_ms,
      rating: t.rating,
      rankOrder: t.rank_order ?? null,
      isInterlude: Boolean(t.is_interlude),
    }))

    const stats = computeAlbumRatingStats(tracks)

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
      averageRating: stats.averageRating,
      ratedCount: stats.ratedCount,
      trackCount: stats.trackCount,
      countedTracks: stats.countedTracks,
      tracks,
      battleRanking,
    }
  })
  .sort(compareAlbumsForShelf)

db.close()

const snapshot = {
  generatedAt: new Date().toISOString(),
  albums,
}

fs.writeFileSync(path.join(OUT_DIR, 'collection-data.json'), JSON.stringify(snapshot, null, 2))
fs.writeFileSync(path.join(OUT_DIR, '.nojekyll'), '')

console.log('Generating dynamic OG share image from top 4 albums...')
const og = await generateOgImage({
  albums,
  outputPaths: [path.join(ROOT_DIR, 'public', 'og-image.jpg'), path.join(OUT_DIR, 'og-image.jpg')],
})

const staticIndexPath = path.join(OUT_DIR, 'index.html')
let staticHtml = fs.readFileSync(staticIndexPath, 'utf8')
staticHtml = staticHtml
  .replace(/og-image\.jpg(?:\?v=[^"']*)?/g, `og-image.jpg?v=${og.hash}`)
  .replace(
    /(<meta\s+property="og:image:width"\s+content=")[^"]*(")/,
    `$1${og.width}$2`
  )
  .replace(
    /(<meta\s+property="og:image:height"\s+content=")[^"]*(")/,
    `$1${og.height}$2`
  )
fs.writeFileSync(staticIndexPath, staticHtml, 'utf8')

console.log(
  `\nStatic site exported to ${OUT_DIR} (${albums.length} albums, og-image.jpg ${og.width}x${og.height} v=${og.hash}).`
)
