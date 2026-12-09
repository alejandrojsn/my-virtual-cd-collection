import crypto from 'node:crypto'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const CSS_WIDTH = 500
const CSS_HEIGHT = 500
const SCALE = 2

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function getRatingTier(album) {
  if (album.inQueue) return 'queue'
  const avg = album.averageRating
  if (avg === null || avg === undefined) return 'unranked'
  if (avg >= 4.25) return 'gold'
  if (avg >= 3.25) return 'warm'
  return 'muted'
}

async function fetchCoverAsDataUri(url) {
  if (!url) return null
  try {
    const res = await fetch(url)
    if (!res.ok) return null
    const contentType = res.headers.get('content-type') || 'image/jpeg'
    const buf = Buffer.from(await res.arrayBuffer())
    return `data:${contentType};base64,${buf.toString('base64')}`
  } catch {
    return null
  }
}

function renderCardHtml(album, coverDataUri) {
  const coverHtml = coverDataUri
    ? `<img src="${coverDataUri}" alt="" class="jewel-cover" />`
    : `<div class="jewel-placeholder"><span class="disc-icon">◎</span><span class="placeholder-title">${escapeHtml(album.title)}</span></div>`

  return `
    <div class="cd-item">
      <div class="jewel-stand">
        <div class="jewel-case">
          <div class="jewel-spine"></div>
          <div class="jewel-cover-wrap">
            ${coverHtml}
            <div class="jewel-sheen"></div>
          </div>
        </div>
        <div class="cd-contact-shadow"></div>
      </div>
    </div>
  `
}

function buildHtml(rows) {
  const baysHtml = rows
    .map(
      (row) => `
      <div class="shelf-bay">
        <div class="bay-interior">
          <div class="shelf-cds">
            ${row.map((item) => renderCardHtml(item.album, item.coverDataUri)).join('\n')}
          </div>
        </div>
        <div class="wood-plank">
          <div class="wood-top-surface"></div>
          <div class="wood-front-edge"></div>
        </div>
      </div>
    `
    )
    .join('\n')

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<style>
  :root {
    --bg-page: #dfd0ba;
    --bg-page-top: #eadec9;
    --text-secondary: #684f3a;
    --accent: #b8661c;
    --oak-frame: #a77949;
    --oak-frame-dark: #875d33;
    --oak-back-top: #c79f70;
    --oak-back-bottom: #b98e5d;
    --oak-plank-top: #ebd1a9;
    --oak-plank-top-deep: #d8b584;
    --oak-plank-front: #c5955d;
    --oak-plank-front-bottom: #a97944;
  }

  * { box-sizing: border-box; }

  html, body {
    margin: 0;
    padding: 0;
    width: ${CSS_WIDTH}px;
    height: ${CSS_HEIGHT}px;
    overflow: hidden;
    background: linear-gradient(180deg, var(--bg-page-top) 0%, var(--bg-page) 100%);
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    -webkit-font-smoothing: antialiased;
    display: flex;
    align-items: center;
    justify-content: center;
  }

  .frame-wrap {
    width: 468px;
  }

  .bookcase {
    border-radius: 14px;
    overflow: hidden;
    border: 8px solid var(--oak-frame);
    border-top-color: #b78958;
    border-bottom-color: var(--oak-frame-dark);
    background: var(--oak-back-bottom);
    box-shadow:
      0 18px 40px rgba(74, 46, 20, 0.24),
      0 4px 10px rgba(74, 46, 20, 0.16),
      inset 0 0 0 1px rgba(255, 236, 205, 0.25);
  }

  .shelf-bay {
    position: relative;
    display: flex;
    flex-direction: column;
  }

  .bay-interior {
    position: relative;
    padding: 20px 20px 0;
    background:
      linear-gradient(180deg, rgba(64, 38, 15, 0.26) 0%, rgba(64, 38, 15, 0.04) 22%, transparent 45%),
      repeating-linear-gradient(
        90deg,
        rgba(255, 240, 215, 0.03) 0px,
        rgba(255, 240, 215, 0.03) 2px,
        rgba(88, 52, 20, 0.035) 2px,
        rgba(88, 52, 20, 0.035) 7px
      ),
      linear-gradient(180deg, var(--oak-back-top) 0%, var(--oak-back-bottom) 100%);
  }

  .shelf-cds {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 18px;
    align-items: end;
    position: relative;
    z-index: 2;
    margin-bottom: -10px;
  }

  .wood-plank {
    position: relative;
    z-index: 1;
  }

  .wood-top-surface {
    height: 16px;
    background:
      repeating-linear-gradient(
        90deg,
        rgba(255, 248, 232, 0.08) 0px,
        rgba(255, 248, 232, 0.08) 3px,
        rgba(130, 82, 36, 0.05) 3px,
        rgba(130, 82, 36, 0.05) 11px
      ),
      linear-gradient(180deg, var(--oak-plank-top-deep) 0%, var(--oak-plank-top) 100%);
    border-top: 1px solid rgba(120, 74, 30, 0.25);
  }

  .wood-front-edge {
    height: 16px;
    background:
      repeating-linear-gradient(
        90deg,
        rgba(255, 240, 212, 0.06) 0px,
        rgba(255, 240, 212, 0.06) 4px,
        rgba(90, 54, 22, 0.07) 4px,
        rgba(90, 54, 22, 0.07) 14px
      ),
      linear-gradient(180deg, var(--oak-plank-front) 0%, var(--oak-plank-front-bottom) 100%);
    border-top: 1px solid rgba(255, 243, 218, 0.45);
    box-shadow: 0 6px 14px rgba(58, 33, 12, 0.32);
  }

  .cd-item {
    display: flex;
    flex-direction: column;
    width: 100%;
    min-width: 0;
  }

  .jewel-stand {
    position: relative;
    width: 100%;
  }

  .jewel-case {
    position: relative;
    z-index: 2;
    display: flex;
    width: 100%;
    aspect-ratio: 1.09 / 1;
    border-radius: 3px 4px 4px 3px;
    overflow: hidden;
    background: #231d18;
    border: 1px solid rgba(255, 255, 255, 0.45);
    box-shadow:
      0 10px 18px rgba(58, 34, 14, 0.42),
      0 3px 5px rgba(42, 24, 9, 0.35),
      inset 0 1px 0 rgba(255, 255, 255, 0.55);
  }

  .cd-contact-shadow {
    position: relative;
    z-index: 1;
    height: 7px;
    margin: -3px 4% 0;
    border-radius: 50%;
    background: radial-gradient(
      ellipse at center,
      rgba(56, 32, 12, 0.58) 0%,
      rgba(56, 32, 12, 0) 72%
    );
  }

  .jewel-spine {
    width: 9%;
    min-width: 12px;
    background:
      repeating-linear-gradient(
        to bottom,
        rgba(255, 255, 255, 0.28) 0px,
        rgba(255, 255, 255, 0.28) 1px,
        rgba(36, 28, 22, 0.72) 1px,
        rgba(36, 28, 22, 0.72) 3px
      );
    border-right: 1px solid rgba(255, 255, 255, 0.32);
    box-shadow: inset -2px 0 4px rgba(0, 0, 0, 0.35);
    flex-shrink: 0;
  }

  .jewel-cover-wrap {
    position: relative;
    flex: 1;
    overflow: hidden;
    background: #3a2d22;
  }

  .jewel-cover {
    width: 100%;
    height: 100%;
    object-fit: cover;
    display: block;
  }

  .jewel-placeholder {
    width: 100%;
    height: 100%;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 6px;
    padding: 12px;
    text-align: center;
    background: linear-gradient(135deg, #efe2ce 0%, #d4be9f 100%);
    color: var(--text-secondary);
  }

  .disc-icon {
    font-size: 32px;
    color: var(--accent);
  }

  .placeholder-title {
    font-size: 12px;
    font-weight: 600;
    line-height: 1.2;
  }

  .jewel-sheen {
    position: absolute;
    inset: 0;
    background: linear-gradient(
      125deg,
      rgba(255, 255, 255, 0.24) 0%,
      rgba(255, 255, 255, 0.06) 35%,
      transparent 39%,
      transparent 100%
    );
    pointer-events: none;
  }

  .rank-pill {
    position: absolute;
    top: 7px;
    left: 7px;
    padding: 2px 7px;
    border-radius: 999px;
    font-size: 11px;
    font-weight: 700;
    letter-spacing: 0.02em;
    background: rgba(34, 22, 12, 0.78);
    color: #fff8ee;
    border: 1px solid rgba(255, 255, 255, 0.25);
  }

  .rating-pill {
    position: absolute;
    top: 7px;
    right: 7px;
    padding: 2px 8px;
    border-radius: 999px;
    font-size: 11.5px;
    font-weight: 700;
    border: 1px solid rgba(255, 255, 255, 0.25);
  }

  .tier-gold {
    background: rgba(242, 181, 68, 0.96);
    color: #261606;
    border-color: rgba(255, 245, 214, 0.75);
  }

  .tier-warm {
    background: rgba(36, 24, 14, 0.82);
    color: #f9d48b;
  }

  .tier-muted {
    background: rgba(36, 24, 14, 0.8);
    color: #e8d9c7;
  }

  .tier-unranked {
    background: rgba(36, 24, 14, 0.72);
    color: #d7c5b0;
    font-weight: 500;
  }

  .tier-queue {
    background: rgba(54, 78, 92, 0.88);
    color: #e6f2f8;
    border-color: rgba(210, 234, 246, 0.35);
    font-weight: 600;
  }
</style>
</head>
<body>
  <div class="frame-wrap">
    <div class="bookcase">
      ${baysHtml}
    </div>
  </div>
</body>
</html>`
}

export async function generateOgImage({ albums, outputPaths }) {
  const ranked = albums.filter((a) => a.averageRating !== null && a.averageRating !== undefined)
  const top4 = (ranked.length >= 4 ? ranked : albums).slice(0, 4)

  const enriched = await Promise.all(
    top4.map(async (album) => ({
      album,
      coverDataUri: await fetchCoverAsDataUri(album.coverUrl),
    }))
  )

  const rows = []
  for (let i = 0; i < enriched.length; i += 2) {
    rows.push(enriched.slice(i, i + 2))
  }

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cd-shelf-og-'))
  const htmlPath = path.join(tmpDir, 'og.html')
  const pngPath = path.join(tmpDir, 'og.png')
  const jpgPath = path.join(tmpDir, 'og.jpg')

  try {
    fs.writeFileSync(htmlPath, buildHtml(rows), 'utf8')

    execFileSync(
      'google-chrome',
      [
        '--headless=new',
        '--disable-gpu',
        '--no-sandbox',
        '--hide-scrollbars',
        `--window-size=${CSS_WIDTH},${CSS_HEIGHT}`,
        `--force-device-scale-factor=${SCALE}`,
        `--screenshot=${pngPath}`,
        `file://${htmlPath}`,
      ],
      { stdio: 'pipe' }
    )

    execFileSync('convert', [pngPath, '-quality', '92', jpgPath], { stdio: 'pipe' })

    const jpgBuffer = fs.readFileSync(jpgPath)
    const hash = crypto.createHash('sha256').update(jpgBuffer).digest('hex').slice(0, 8)

    for (const outPath of outputPaths) {
      fs.mkdirSync(path.dirname(outPath), { recursive: true })
      fs.writeFileSync(outPath, jpgBuffer)
    }

    return {
      width: CSS_WIDTH * SCALE,
      height: CSS_HEIGHT * SCALE,
      hash,
    }
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true })
  }
}
