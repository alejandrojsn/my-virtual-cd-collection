import { reactive } from 'vue'

export const cdOpenState = reactive({
  active: false,
  phase: 'idle', // 'idle' | 'start' | 'open' | 'fade'
  album: null,
  originRect: null,
})

let timers = []
let activeRouter = null

function clearTimers() {
  for (const id of timers) {
    clearTimeout(id)
  }
  timers = []
}

function prefersReducedMotion() {
  return (
    typeof window !== 'undefined' &&
    window.matchMedia &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  )
}

export function startCdOpen(album, sourceEl, router) {
  if (!album || !router) return

  if (prefersReducedMotion()) {
    router.push(`/album/${album.id}`)
    return
  }

  let rect = null
  if (sourceEl && typeof sourceEl.getBoundingClientRect === 'function') {
    const r = sourceEl.getBoundingClientRect()
    if (r.width > 0 && r.height > 0) {
      rect = {
        left: r.left,
        top: r.top,
        width: r.width,
        height: r.height,
      }
    }
  }

  if (!rect) {
    router.push(`/album/${album.id}`)
    return
  }

  clearTimers()
  activeRouter = router

  cdOpenState.album = album
  cdOpenState.originRect = rect
  cdOpenState.phase = 'start'
  cdOpenState.active = true

  // Next frame: swing the jewel case cover open right in its spot on the shelf
  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      if (!cdOpenState.active) return
      cdOpenState.phase = 'open'
    })
  })

  // Navigate to the detail page after the disc is revealed
  timers.push(
    setTimeout(async () => {
      if (!cdOpenState.active) return
      cdOpenState.phase = 'fade'
      try {
        await router.push(`/album/${album.id}`)
      } catch {
        // Ignore duplicate navigation
      }
    }, 760)
  )

  // Clean up after fade completes
  timers.push(
    setTimeout(() => {
      cdOpenState.active = false
      cdOpenState.phase = 'idle'
      cdOpenState.album = null
      cdOpenState.originRect = null
      activeRouter = null
    }, 960)
  )
}

export function skipCdOpen() {
  if (!cdOpenState.active || !cdOpenState.album) return
  const albumId = cdOpenState.album.id
  const router = activeRouter
  clearTimers()
  cdOpenState.active = false
  cdOpenState.phase = 'idle'
  cdOpenState.album = null
  cdOpenState.originRect = null
  activeRouter = null
  if (router) {
    router.push(`/album/${albumId}`).catch(() => {})
  }
}
