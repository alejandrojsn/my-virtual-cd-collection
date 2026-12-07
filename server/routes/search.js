import { Router } from 'express'

export function createSearchRouter({ itunes, db }) {
  const router = Router()

  router.get('/', async (req, res) => {
    const q = String(req.query.q || '').trim()
    if (!q) {
      return res.json({ results: [] })
    }

    try {
      const results = await itunes.searchAlbums(q)
      const existingRows = db
        .prepare('SELECT external_id FROM albums WHERE external_id IS NOT NULL')
        .all()
      const existingIds = new Set(existingRows.map((row) => row.external_id))

      const annotated = results.map((item) => ({
        ...item,
        alreadyAdded: existingIds.has(item.collectionId),
      }))

      res.json({ results: annotated })
    } catch (err) {
      console.error('Search error:', err)
      res.status(502).json({ error: 'Could not reach the music catalog right now. Please try again.' })
    }
  })

  return router
}
