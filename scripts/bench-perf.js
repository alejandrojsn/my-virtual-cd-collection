import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const TARGET_URL = process.env.BENCH_URL || 'http://localhost:3001'
const RUNS = Number.parseInt(process.env.BENCH_RUNS || '3', 10)
const DEBUG_PORT = 9229

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

async function waitForChromeEndpoint(port, timeoutMs = 10000) {
  const start = Date.now()
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(`http://127.0.0.1:${port}/json/list`)
      if (res.ok) {
        const targets = await res.json()
        const page = targets.find((t) => t.type === 'page' && t.webSocketDebuggerUrl)
        if (page) return page.webSocketDebuggerUrl
      }
    } catch {
      // keep waiting
    }
    await sleep(150)
  }
  throw new Error('Timed out waiting for Chrome DevTools endpoint')
}

function createCdpClient(wsUrl) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(wsUrl)
    let nextId = 1
    const pending = new Map()

    ws.addEventListener('open', () => {
      resolve({
        send(method, params = {}) {
          const id = nextId++
          return new Promise((res, rej) => {
            pending.set(id, { res, rej })
            ws.send(JSON.stringify({ id, method, params }))
          })
        },
        close() {
          ws.close()
        },
      })
    })

    ws.addEventListener('message', (event) => {
      const msg = JSON.parse(String(event.data))
      if (msg.id && pending.has(msg.id)) {
        const { res, rej } = pending.get(msg.id)
        pending.delete(msg.id)
        if (msg.error) rej(new Error(msg.error.message))
        else res(msg.result)
      }
    })

    ws.addEventListener('error', reject)
  })
}

function metricsToMap(metricsResult) {
  const map = {}
  for (const m of metricsResult.metrics || []) {
    map[m.name] = m.value
  }
  return map
}

function diffMetrics(before, after) {
  const keys = [
    'LayoutCount',
    'RecalcStyleCount',
    'LayoutDuration',
    'RecalcStyleDuration',
    'ScriptDuration',
    'TaskDuration',
    'Nodes',
  ]
  const out = {}
  for (const k of keys) {
    if (k === 'Nodes') {
      out[k] = after[k] ?? 0
    } else {
      const delta = (after[k] ?? 0) - (before[k] ?? 0)
      out[k] = k.endsWith('Duration') ? Number((delta * 1000).toFixed(2)) : delta
    }
  }
  return out
}

function summarizeFrames(deltas) {
  if (!deltas.length) {
    return { frames: 0, avgFps: 0, avgMs: 0, p95Ms: 0, maxMs: 0, over20ms: 0, over33ms: 0 }
  }
  const sorted = [...deltas].sort((a, b) => a - b)
  const sum = deltas.reduce((a, b) => a + b, 0)
  const avgMs = sum / deltas.length
  const p95Ms = sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))]
  const maxMs = sorted[sorted.length - 1]
  return {
    frames: deltas.length,
    avgFps: Number((1000 / avgMs).toFixed(1)),
    avgMs: Number(avgMs.toFixed(2)),
    p95Ms: Number(p95Ms.toFixed(2)),
    maxMs: Number(maxMs.toFixed(2)),
    over20ms: deltas.filter((d) => d > 20).length,
    over33ms: deltas.filter((d) => d > 33).length,
  }
}

async function evalJs(cdp, expression) {
  const res = await cdp.send('Runtime.evaluate', {
    expression,
    awaitPromise: true,
    returnByValue: true,
  })
  if (res.exceptionDetails) {
    throw new Error(res.exceptionDetails.text || 'Evaluation failed')
  }
  return res.result.value
}

async function runSinglePass(cdp) {
  await cdp.send('Page.navigate', { url: TARGET_URL })
  await sleep(1200)

  // Wait until CDs are rendered
  await evalJs(
    cdp,
    `new Promise((resolve) => {
      const check = () => {
        if (document.querySelectorAll('.jewel-case').length > 0) resolve(true)
        else setTimeout(check, 50)
      }
      check()
    })`
  )
  await sleep(400)

  // 1. Expand all shelves so we stress-test the full collection during scroll
  const expandedCount = await evalJs(
    cdp,
    `(() => {
      const btns = [...document.querySelectorAll('.shelf-show-more-btn')]
      btns.forEach((b) => b.click())
      return btns.length
    })()`
  )
  await sleep(500)

  // 2. Measure scroll performance across full expanded page
  const beforeScroll = metricsToMap(await cdp.send('Performance.getMetrics'))
  const scrollDeltas = await evalJs(
    cdp,
    `new Promise((resolve) => {
      const maxY = Math.max(800, document.documentElement.scrollHeight - window.innerHeight)
      const deltas = []
      let last = performance.now()
      let step = 0
      const totalSteps = 70
      function tick(now) {
        deltas.push(now - last)
        last = now
        step++
        const progress = step <= 35 ? step / 35 : (70 - step) / 35
        window.scrollTo(0, Math.round(maxY * progress))
        if (step < totalSteps) {
          requestAnimationFrame(tick)
        } else {
          window.scrollTo(0, 0)
          resolve(deltas.slice(1))
        }
      }
      requestAnimationFrame(tick)
    })`
  )
  const afterScroll = metricsToMap(await cdp.send('Performance.getMetrics'))
  const scrollMetrics = diffMetrics(beforeScroll, afterScroll)

  await sleep(300)

  // 3. Measure CD open animation performance (clicking first CD on shelf)
  const beforeOpen = metricsToMap(await cdp.send('Performance.getMetrics'))
  const openDeltas = await evalJs(
    cdp,
    `new Promise((resolve) => {
      const deltas = []
      let last = performance.now()
      const start = last
      const firstCd = document.querySelector('.cd-item')
      firstCd.click()
      function tick(now) {
        deltas.push(now - last)
        last = now
        if (now - start < 1050) {
          requestAnimationFrame(tick)
        } else {
          resolve(deltas.slice(1))
        }
      }
      requestAnimationFrame(tick)
    })`
  )
  const afterOpen = metricsToMap(await cdp.send('Performance.getMetrics'))
  const openMetrics = diffMetrics(beforeOpen, afterOpen)

  // 4. Measure hover sweep across 10 CDs after returning to shelf
  await cdp.send('Page.navigate', { url: TARGET_URL })
  await sleep(700)

  return {
    expandedCount,
    scroll: {
      ...summarizeFrames(scrollDeltas),
      ...scrollMetrics,
    },
    openAnim: {
      ...summarizeFrames(openDeltas),
      ...openMetrics,
    },
  }
}

function avgStat(runs, section, key) {
  const vals = runs.map((r) => r[section][key])
  return Number((vals.reduce((a, b) => a + b, 0) / vals.length).toFixed(2))
}

async function main() {
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cd-shelf-bench-'))
  const chrome = spawn(
    'google-chrome',
    [
      '--headless=new',
      '--no-sandbox',
      '--disable-gpu-sandbox',
      `--remote-debugging-port=${DEBUG_PORT}`,
      `--user-data-dir=${userDataDir}`,
      '--window-size=1280,900',
      'about:blank',
    ],
    { stdio: 'ignore' }
  )

  try {
    const wsUrl = await waitForChromeEndpoint(DEBUG_PORT)
    const cdp = await createCdpClient(wsUrl)
    await cdp.send('Page.enable')
    await cdp.send('Runtime.enable')
    await cdp.send('Performance.enable')
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: 1280,
      height: 900,
      deviceScaleFactor: 1,
      mobile: false,
    })

    // Warmup pass
    await runSinglePass(cdp)

    const results = []
    for (let i = 0; i < RUNS; i++) {
      results.push(await runSinglePass(cdp))
    }

    const summary = {
      url: TARGET_URL,
      runs: RUNS,
      scroll: {
        avgFps: avgStat(results, 'scroll', 'avgFps'),
        avgMs: avgStat(results, 'scroll', 'avgMs'),
        p95Ms: avgStat(results, 'scroll', 'p95Ms'),
        maxMs: avgStat(results, 'scroll', 'maxMs'),
        over20ms: avgStat(results, 'scroll', 'over20ms'),
        over33ms: avgStat(results, 'scroll', 'over33ms'),
        LayoutDurationMs: avgStat(results, 'scroll', 'LayoutDuration'),
        RecalcStyleDurationMs: avgStat(results, 'scroll', 'RecalcStyleDuration'),
        ScriptDurationMs: avgStat(results, 'scroll', 'ScriptDuration'),
        TaskDurationMs: avgStat(results, 'scroll', 'TaskDuration'),
        Nodes: avgStat(results, 'scroll', 'Nodes'),
      },
      openAnim: {
        avgFps: avgStat(results, 'openAnim', 'avgFps'),
        avgMs: avgStat(results, 'openAnim', 'avgMs'),
        p95Ms: avgStat(results, 'openAnim', 'p95Ms'),
        maxMs: avgStat(results, 'openAnim', 'maxMs'),
        over20ms: avgStat(results, 'openAnim', 'over20ms'),
        over33ms: avgStat(results, 'openAnim', 'over33ms'),
        LayoutDurationMs: avgStat(results, 'openAnim', 'LayoutDuration'),
        RecalcStyleDurationMs: avgStat(results, 'openAnim', 'RecalcStyleDuration'),
        ScriptDurationMs: avgStat(results, 'openAnim', 'ScriptDuration'),
        TaskDurationMs: avgStat(results, 'openAnim', 'TaskDuration'),
      },
    }

    console.log(JSON.stringify(summary, null, 2))
    cdp.close()
  } finally {
    chrome.kill('SIGTERM')
    await new Promise((resolve) => {
      chrome.once('exit', resolve)
      setTimeout(resolve, 1500)
    })
    try {
      fs.rmSync(userDataDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 })
    } catch {
      // Ignore temp profile cleanup races
    }
  }
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
