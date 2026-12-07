import { createDatabase } from './db.js'
import { createCatalogClient } from './services/catalog.js'
import { createApp } from './app.js'

const PORT = Number.parseInt(process.env.PORT || '3001', 10)
const db = createDatabase()
const catalog = createCatalogClient()
const app = createApp({ db, itunes: catalog })

app.listen(PORT, () => {
  console.log(`CD Shelf API running on http://localhost:${PORT}`)
})
