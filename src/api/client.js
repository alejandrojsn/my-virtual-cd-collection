export const IS_STATIC_SITE = import.meta.env.VITE_STATIC_SITE === 'true'

let cachedSnapshotPromise = null

async function loadStaticSnapshot() {
  if (!cachedSnapshotPromise) {
    cachedSnapshotPromise = fetch(`./collection-data.json?t=${Date.now()}`, {
      cache: 'no-store',
    }).then(async (res) => {
      if (!res.ok) throw new Error('Could not load collection snapshot.')
      return res.json()
    })
  }
  return cachedSnapshotPromise
}

function hashString(str) {
  let h = 2166136261
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

function pickSeeded(list, seedStr, offset = 0) {
  if (!list.length) return null
  const idx = (hashString(seedStr) + offset) % list.length
  return list[idx]
}

let staticRerollOffset = 0

async function request(url, options = {}) {
  const res = await fetch(url, {
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
    ...options,
  })

  if (res.status === 204) return null

  const data = await res.json().catch(() => ({}))
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`)
  }
  return data
}

export const api = {
  async searchAlbums(query) {
    if (IS_STATIC_SITE) return []
    const params = new URLSearchParams({ q: query })
    const data = await request(`/api/search?${params.toString()}`)
    return data.results
  },

  async listAlbums() {
    if (IS_STATIC_SITE) {
      const snapshot = await loadStaticSnapshot()
      return snapshot.albums
    }
    const data = await request('/api/albums')
    return data.albums
  },

  async getAlbum(id) {
    if (IS_STATIC_SITE) {
      const snapshot = await loadStaticSnapshot()
      const numId = Number.parseInt(id, 10)
      const found = snapshot.albums.find((a) => a.id === numId)
      if (!found) throw new Error('Album not found')
      return found
    }
    const data = await request(`/api/albums/${id}`)
    return data.album
  },

  async addAlbumByCollectionId(collectionId, inQueue = false) {
    const data = await request('/api/albums', {
      method: 'POST',
      body: JSON.stringify({ collectionId, inQueue }),
    })
    return data.album
  },

  async addAlbumManual(payload) {
    const data = await request('/api/albums', {
      method: 'POST',
      body: JSON.stringify(payload),
    })
    return data.album
  },

  async deleteAlbum(id) {
    return request(`/api/albums/${id}`, {
      method: 'DELETE',
    })
  },

  async rateTrack(trackId, rating) {
    return request(`/api/tracks/${trackId}/rating`, {
      method: 'PATCH',
      body: JSON.stringify({ rating }),
    })
  },

  async setTrackInterlude(trackId, isInterlude) {
    return request(`/api/tracks/${trackId}/interlude`, {
      method: 'PATCH',
      body: JSON.stringify({ isInterlude }),
    })
  },

  async reorderTracks(albumId, trackIds) {
    const data = await request(`/api/albums/${albumId}/track-order`, {
      method: 'PATCH',
      body: JSON.stringify({ trackIds }),
    })
    return data.album
  },

  async saveBattleRanking(albumId, entries) {
    const data = await request(`/api/albums/${albumId}/battle`, {
      method: 'PUT',
      body: JSON.stringify({ entries }),
    })
    return data.album
  },

  async setAlbumQueue(albumId, inQueue) {
    const data = await request(`/api/albums/${albumId}/queue`, {
      method: 'PATCH',
      body: JSON.stringify({ inQueue }),
    })
    return data.album
  },

  async getDailyChoice(date) {
    if (IS_STATIC_SITE) {
      const snapshot = await loadStaticSnapshot()
      const revisitPool = snapshot.albums.filter((a) => !a.inQueue)
      const queuePool = snapshot.albums.filter((a) => a.inQueue && a.averageRating === null)
      return {
        date,
        revisit: pickSeeded(revisitPool, `revisit:${date}`, staticRerollOffset),
        queue: pickSeeded(queuePool, `queue:${date}`, staticRerollOffset),
      }
    }
    const params = new URLSearchParams({ date })
    return request(`/api/daily-choice?${params.toString()}`)
  },

  async rerollDailyChoice(date) {
    if (IS_STATIC_SITE) {
      staticRerollOffset += 1
      return this.getDailyChoice(date)
    }
    return request('/api/daily-choice/reroll', {
      method: 'POST',
      body: JSON.stringify({ date }),
    })
  },
}
