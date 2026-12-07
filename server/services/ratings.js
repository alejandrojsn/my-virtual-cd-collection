export const TOP_TRACKS_LIMIT = 12

export function computeAlbumRatingStats(tracks) {
  const eligible = tracks.filter((t) => !t.isInterlude)
  const rated = eligible.filter((t) => t.rating !== null && t.rating !== undefined)

  if (rated.length === 0) {
    return {
      averageRating: null,
      ratedCount: 0,
      trackCount: eligible.length,
      countedTracks: 0,
    }
  }

  const topRated = [...rated]
    .sort((a, b) => b.rating - a.rating)
    .slice(0, TOP_TRACKS_LIMIT)

  const sum = topRated.reduce((acc, t) => acc + t.rating, 0)
  return {
    averageRating: Number((sum / topRated.length).toFixed(2)),
    ratedCount: rated.length,
    trackCount: eligible.length,
    countedTracks: topRated.length,
  }
}

export function compareAlbumsForShelf(a, b) {
  const aRanked = a.averageRating !== null && a.averageRating !== undefined
  const bRanked = b.averageRating !== null && b.averageRating !== undefined
  if (aRanked && !bRanked) return -1
  if (!aRanked && bRanked) return 1
  if (aRanked && bRanked && b.averageRating !== a.averageRating) {
    return b.averageRating - a.averageRating
  }
  const artistCmp = a.artist.localeCompare(b.artist, undefined, { sensitivity: 'base' })
  if (artistCmp !== 0) return artistCmp
  return a.title.localeCompare(b.title, undefined, { sensitivity: 'base' })
}
