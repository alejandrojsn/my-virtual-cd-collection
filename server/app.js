import express from 'express'
import fs from 'node:fs'
import path from 'node:path'
import { createSearchRouter } from './routes/search.js'
import { createAlbumsRouter } from './routes/albums.js'

export function createApp({ db, itunes }) {
  const app = express()
  app.use(express.json())

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true })
  })

  app.use('/api/search', createSearchRouter({ itunes, db }))
  app.use('/api', createAlbumsRouter({ db, itunes }))

  // Serve built Vue app in production
  const distDir = path.resolve(process.cwd(), 'dist')
  if (process.env.NODE_ENV === 'production' && fs.existsSync(distDir)) {
    app.use(express.static(distDir))
    app.get('/{*splat}', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'))
    })
  }

  return app
}
