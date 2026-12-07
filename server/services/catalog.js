const DEEZER_BASE_URL = 'https://api.deezer.com'

export function extractReleaseYear(releaseDate) {
  if (!releaseDate) return null
  const year = Number.parseInt(String(releaseDate).slice(0, 4), 10)
  return Number.isNaN(year) ? null : year
}

export function createCatalogClient(fetchImpl = fetch) {
  async function searchAlbums(query, limit = 15) {
    const trimmed = String(query || '').trim()
    if (!trimmed) return []

    const params = new URLSearchParams({
      q: trimmed,
      limit: String(Math.max(limit * 2, 25)),
    })

    const res = await fetchImpl(`${DEEZER_BASE_URL}/search/album?${params.toString()}`)
    if (!res.ok) {
      throw new Error(`Catalog search failed with status ${res.status}`)
    }

    const data = await res.json()
    const results = Array.isArray(data.data) ? data.data : []

    const mapped = results
      .filter((item) => item && item.id)
      .map((item, index) => {
        const trackCount = item.nb_tracks || 0
        const isSingle = item.record_type === 'single' || trackCount <= 2
        return {
          collectionId: String(item.id),
          title: item.title || 'Untitled Album',
          artist: item.artist?.name || 'Unknown Artist',
          releaseYear: extractReleaseYear(item.release_date),
          coverUrl: item.cover_xl || item.cover_big || item.cover_medium || null,
          trackCount,
          _isSingle: isSingle,
          _index: index,
        }
      })

    // Prefer full albums/EPs over 1-2 track singles while keeping Deezer popularity order
    mapped.sort((a, b) => Number(a._isSingle) - Number(b._isSingle) || a._index - b._index)

    return mapped.slice(0, limit).map(({ _isSingle, _index, ...rest }) => rest)
  }

  async function lookupAlbum(collectionId) {
    const id = String(collectionId || '').trim()
    if (!id) return null

    const res = await fetchImpl(`${DEEZER_BASE_URL}/album/${encodeURIComponent(id)}`)
    if (!res.ok) {
      throw new Error(`Catalog lookup failed with status ${res.status}`)
    }

    const album = await res.json()
    if (!album || album.error || !album.id) return null

    const rawTracks = Array.isArray(album.tracks?.data) ? album.tracks.data : []
    const tracks = rawTracks.map((track, idx) => ({
      discNumber: track.disk_number || 1,
      trackNumber: track.track_position || idx + 1,
      title: track.title || `Track ${idx + 1}`,
      durationMs: typeof track.duration === 'number' ? track.duration * 1000 : null,
    }))

    return {
      collectionId: String(album.id),
      title: album.title || 'Untitled Album',
      artist: album.artist?.name || 'Unknown Artist',
      releaseYear: extractReleaseYear(album.release_date),
      coverUrl: album.cover_xl || album.cover_big || album.cover_medium || null,
      tracks,
    }
  }

  return { searchAlbums, lookupAlbum }
}
