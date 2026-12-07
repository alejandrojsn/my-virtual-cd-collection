import { execSync } from 'node:child_process'
import path from 'node:path'

const ROOT_DIR = process.cwd()
const STATIC_DIR = path.resolve(ROOT_DIR, 'static-site')

const remoteUrl = execSync('git remote get-url origin', { cwd: ROOT_DIR }).toString().trim()

// Rebuild static site fresh from the current SQLite database
execSync('node scripts/export-static.js', { cwd: ROOT_DIR, stdio: 'inherit' })

// Publish static-site/ contents to the gh-pages branch
const cmds = [
  'git init -b gh-pages',
  'git add -A',
  `git commit -m "Publish static collection (${new Date().toISOString().slice(0, 10)})"`,
  `git push -f "${remoteUrl}" gh-pages`,
]

for (const cmd of cmds) {
  execSync(cmd, { cwd: STATIC_DIR, stdio: 'inherit' })
}

console.log('\nPublished to gh-pages branch!')
