<script setup>
import { computed, onMounted, ref } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import { api, IS_STATIC_SITE } from '../api/client.js'
import SongBattleModal from '../components/SongBattleModal.vue'

const RATING_CRITERIA = [
  { value: 1, label: 'Hate it' },
  { value: 2, label: "Don't like it" },
  { value: 3, label: 'Neutral' },
  { value: 4, label: 'Like it' },
  { value: 5, label: 'Love it' },
]

const route = useRoute()
const router = useRouter()

const album = ref(null)
const loading = ref(true)
const error = ref('')
const sortBy = ref('order') // 'order' | 'rating' | 'battle'
const showBattleModal = ref(false)
const confirmingDelete = ref(false)
const deleting = ref(false)
const togglingQueue = ref(false)
const ratingError = ref('')
const hoveredTrackId = ref(null)
const hoveredValue = ref(null)

// Drag-and-drop state (active only in 'rating' sort mode within the same rating tier)
const draggingTrackId = ref(null)
const dragOverTrackId = ref(null)
const dragOverPosition = ref('before') // 'before' | 'after'

async function loadAlbum() {
  loading.value = true
  error.value = ''
  try {
    album.value = await api.getAlbum(route.params.id)
  } catch (err) {
    error.value = err.message || 'Could not load album.'
  } finally {
    loading.value = false
  }
}

const ratingCounts = computed(() => {
  const counts = new Map()
  if (!album.value?.tracks) return counts
  for (const t of album.value.tracks) {
    if (!t.isInterlude && t.rating !== null && t.rating !== undefined) {
      counts.set(t.rating, (counts.get(t.rating) || 0) + 1)
    }
  }
  return counts
})

const hasTiedRatings = computed(() => {
  for (const count of ratingCounts.value.values()) {
    if (count > 1) return true
  }
  return false
})

function isTrackDraggable(track) {
  if (IS_STATIC_SITE) return false
  if (track.isInterlude) return false
  if (sortBy.value !== 'rating') return false
  if (track.rating === null || track.rating === undefined) return false
  return (ratingCounts.value.get(track.rating) || 0) > 1
}

const eligibleTrackCount = computed(() =>
  album.value?.tracks ? album.value.tracks.filter((t) => !t.isInterlude).length : 0
)

const battleEntriesByTrackId = computed(() => {
  const map = new Map()
  if (!album.value?.battleRanking?.entries) return map
  for (const entry of album.value.battleRanking.entries) {
    map.set(entry.trackId, entry)
  }
  return map
})

const hasBattleRanking = computed(() => battleEntriesByTrackId.value.size > 0)

const hasAnyRatedTracks = computed(() => (album.value?.ratedCount ?? 0) > 0)

const showSortToggle = computed(() => {
  if (!IS_STATIC_SITE) return true
  return hasAnyRatedTracks.value || hasBattleRanking.value
})

function ratingLabel(value) {
  return RATING_CRITERIA.find((c) => c.value === value)?.label || ''
}

function ratingTooltip(value, isCurrent = false) {
  if (isCurrent) return `${value} ★ — Click to clear rating`
  const label = ratingLabel(value)
  return label ? `${value} ★ · ${label}` : `${value} ★`
}

function setStarHover(trackId, value) {
  hoveredTrackId.value = trackId
  hoveredValue.value = value
}

function clearStarHover(trackId) {
  if (hoveredTrackId.value === trackId) {
    hoveredTrackId.value = null
    hoveredValue.value = null
  }
}

function displayedRating(track) {
  if (hoveredTrackId.value === track.id && hoveredValue.value !== null) {
    return hoveredValue.value
  }
  return track.rating
}

function starFillState(track, starIndex) {
  const val = displayedRating(track)
  if (val === null || val === undefined) return 'empty'
  if (val >= starIndex) return 'full'
  if (val >= starIndex - 0.5) return 'half'
  return 'empty'
}

const sortedTracks = computed(() => {
  if (!album.value?.tracks) return []
  const list = [...album.value.tracks]

  if (sortBy.value === 'battle' && hasBattleRanking.value) {
    return list.sort((a, b) => {
      const aEntry = battleEntriesByTrackId.value.get(a.id)
      const bEntry = battleEntriesByTrackId.value.get(b.id)
      const aPos = aEntry ? aEntry.rankPosition : Number.MAX_SAFE_INTEGER
      const bPos = bEntry ? bEntry.rankPosition : Number.MAX_SAFE_INTEGER
      if (aPos !== bPos) return aPos - bPos
      return a.discNumber - b.discNumber || a.trackNumber - b.trackNumber
    })
  }

  if (sortBy.value === 'rating') {
    return list.sort((a, b) => {
      if (a.isInterlude && !b.isInterlude) return 1
      if (!a.isInterlude && b.isInterlude) return -1
      const aRated = !a.isInterlude && a.rating !== null && a.rating !== undefined
      const bRated = !b.isInterlude && b.rating !== null && b.rating !== undefined
      if (aRated && !bRated) return -1
      if (!aRated && bRated) return 1
      if (aRated && bRated && b.rating !== a.rating) {
        return b.rating - a.rating
      }
      if (aRated && bRated) {
        const aOrder = a.rankOrder !== null && a.rankOrder !== undefined ? a.rankOrder : Number.MAX_SAFE_INTEGER
        const bOrder = b.rankOrder !== null && b.rankOrder !== undefined ? b.rankOrder : Number.MAX_SAFE_INTEGER
        if (aOrder !== bOrder) return aOrder - bOrder
      }
      return a.discNumber - b.discNumber || a.trackNumber - b.trackNumber
    })
  }

  return list.sort((a, b) => a.discNumber - b.discNumber || a.trackNumber - b.trackNumber)
})

const hasMultipleDiscs = computed(() => {
  if (!album.value?.tracks) return false
  return new Set(album.value.tracks.map((t) => t.discNumber)).size > 1
})

function formatDuration(ms) {
  if (!ms) return ''
  const totalSeconds = Math.round(ms / 1000)
  const minutes = Math.floor(totalSeconds / 60)
  const seconds = totalSeconds % 60
  return `${minutes}:${String(seconds).padStart(2, '0')}`
}

async function handleRate(track, value) {
  if (IS_STATIC_SITE) return
  ratingError.value = ''
  const nextRating = track.rating === value ? null : value
  const previousRating = track.rating
  const previousRankOrder = track.rankOrder

  track.rating = nextRating
  track.rankOrder = null
  recomputeLocalAverage()

  try {
    const res = await api.rateTrack(track.id, nextRating)
    track.rating = res.track.rating
    track.rankOrder = res.track.rankOrder
    album.value.averageRating = res.albumSummary.averageRating
    album.value.ratedCount = res.albumSummary.ratedCount
    album.value.trackCount = res.albumSummary.trackCount
    album.value.countedTracks = res.albumSummary.countedTracks
    album.value.inQueue = res.albumSummary.inQueue
  } catch (err) {
    track.rating = previousRating
    track.rankOrder = previousRankOrder
    recomputeLocalAverage()
    ratingError.value = err.message || 'Could not save rating.'
  }
}

async function handleToggleInterlude(track) {
  if (IS_STATIC_SITE) return
  ratingError.value = ''
  const nextVal = !track.isInterlude
  const prevVal = track.isInterlude

  track.isInterlude = nextVal
  recomputeLocalAverage()

  try {
    const res = await api.setTrackInterlude(track.id, nextVal)
    track.isInterlude = res.track.isInterlude
    album.value.averageRating = res.albumSummary.averageRating
    album.value.ratedCount = res.albumSummary.ratedCount
    album.value.trackCount = res.albumSummary.trackCount
    album.value.countedTracks = res.albumSummary.countedTracks
  } catch (err) {
    track.isInterlude = prevVal
    recomputeLocalAverage()
    ratingError.value = err.message || 'Could not update interlude status.'
  }
}

function handleDragStart(event, track) {
  if (!isTrackDraggable(track)) {
    event.preventDefault()
    return
  }
  draggingTrackId.value = track.id
  event.dataTransfer.effectAllowed = 'move'
  event.dataTransfer.setData('text/plain', String(track.id))
}

function handleDragOver(event, targetTrack) {
  if (draggingTrackId.value === null || draggingTrackId.value === targetTrack.id) return
  const draggedTrack = album.value?.tracks.find((t) => t.id === draggingTrackId.value)
  if (!draggedTrack || draggedTrack.rating !== targetTrack.rating) {
    dragOverTrackId.value = null
    return
  }

  event.preventDefault()
  event.dataTransfer.dropEffect = 'move'
  const rect = event.currentTarget.getBoundingClientRect()
  const midpoint = rect.top + rect.height / 2
  dragOverTrackId.value = targetTrack.id
  dragOverPosition.value = event.clientY < midpoint ? 'before' : 'after'
}

function handleDragLeave(event, targetTrack) {
  if (dragOverTrackId.value === targetTrack.id && !event.currentTarget.contains(event.relatedTarget)) {
    dragOverTrackId.value = null
  }
}

async function handleDrop(event, targetTrack) {
  event.preventDefault()
  const sourceId = draggingTrackId.value
  const position = dragOverPosition.value
  resetDragState()

  if (sourceId === null || sourceId === targetTrack.id || !album.value) return

  const draggedTrack = album.value.tracks.find((t) => t.id === sourceId)
  if (!draggedTrack || draggedTrack.rating !== targetTrack.rating) return

  // Reorder tracks within this rating tier based on current sorted order
  const tierTracks = sortedTracks.value.filter((t) => t.rating === targetTrack.rating)
  const withoutSource = tierTracks.filter((t) => t.id !== sourceId)
  const targetIdx = withoutSource.findIndex((t) => t.id === targetTrack.id)
  if (targetIdx === -1) return

  const insertIdx = position === 'after' ? targetIdx + 1 : targetIdx
  withoutSource.splice(insertIdx, 0, draggedTrack)

  const previousOrders = new Map(tierTracks.map((t) => [t.id, t.rankOrder]))

  // Optimistically apply new rankOrder
  withoutSource.forEach((t, idx) => {
    t.rankOrder = idx
  })

  try {
    ratingError.value = ''
    await api.reorderTracks(
      album.value.id,
      withoutSource.map((t) => t.id)
    )
  } catch (err) {
    // Revert on error
    for (const t of tierTracks) {
      t.rankOrder = previousOrders.get(t.id)
    }
    ratingError.value = err.message || 'Could not save track order.'
  }
}

function resetDragState() {
  draggingTrackId.value = null
  dragOverTrackId.value = null
}

function recomputeLocalAverage() {
  if (!album.value) return
  const eligible = album.value.tracks.filter((t) => !t.isInterlude)
  const rated = eligible.filter((t) => t.rating !== null && t.rating !== undefined)
  album.value.trackCount = eligible.length
  album.value.ratedCount = rated.length
  if (rated.length === 0) {
    album.value.averageRating = null
    album.value.countedTracks = 0
  } else {
    const topRated = [...rated].sort((a, b) => b.rating - a.rating).slice(0, 12)
    const sum = topRated.reduce((acc, t) => acc + t.rating, 0)
    album.value.averageRating = Number((sum / topRated.length).toFixed(2))
    album.value.countedTracks = topRated.length
  }
}

async function handleDelete() {
  if (!album.value || deleting.value) return
  deleting.value = true
  try {
    await api.deleteAlbum(album.value.id)
    router.push('/')
  } catch (err) {
    ratingError.value = err.message || 'Could not remove album.'
    deleting.value = false
  }
}

function handleBattleSaved(updatedAlbum) {
  album.value = updatedAlbum
  sortBy.value = 'battle'
}

async function handleToggleQueue() {
  if (!album.value || togglingQueue.value) return
  togglingQueue.value = true
  ratingError.value = ''
  try {
    album.value = await api.setAlbumQueue(album.value.id, !album.value.inQueue)
  } catch (err) {
    ratingError.value = err.message || 'Could not update queue status.'
  } finally {
    togglingQueue.value = false
  }
}

onMounted(loadAlbum)
</script>

<template>
  <div class="detail-wrap">
    <nav class="detail-nav">
      <RouterLink to="/" class="btn-ghost">← Back to Shelf</RouterLink>

      <div v-if="album && !IS_STATIC_SITE" class="delete-area">
        <template v-if="!confirmingDelete">
          <button class="btn-ghost danger-ghost" @click="confirmingDelete = true">
            Remove Album
          </button>
        </template>
        <template v-else>
          <span class="confirm-text">Remove from shelf?</span>
          <button class="btn-danger" :disabled="deleting" @click="handleDelete">
            {{ deleting ? 'Removing…' : 'Yes, Remove' }}
          </button>
          <button class="btn-ghost" @click="confirmingDelete = false">Cancel</button>
        </template>
      </div>
    </nav>

    <div v-if="loading" class="status-msg">Loading album…</div>
    <div v-else-if="error" class="status-msg error">{{ error }}</div>

    <template v-else-if="album">
      <section class="hero">
        <div class="hero-jewel">
          <div class="hero-spine" aria-hidden="true"></div>
          <div class="hero-cover-wrap">
            <img
              v-if="album.coverUrl"
              :src="album.coverUrl"
              :alt="`${album.title} cover`"
              class="hero-cover"
            />
            <div v-else class="hero-placeholder">◎</div>
            <div class="hero-sheen" aria-hidden="true"></div>
          </div>
        </div>

        <div class="hero-info">
          <div class="hero-artist">
            {{ album.artist }}
            <span v-if="album.releaseYear" class="hero-year">· {{ album.releaseYear }}</span>
          </div>
          <h1 class="hero-title">{{ album.title }}</h1>

          <div class="hero-actions-row">
            <div class="score-card">
              <div v-if="album.averageRating !== null" class="score-main">
                <span class="score-star">★</span>
                <span class="score-number">{{ album.averageRating.toFixed(2) }}</span>
                <span class="score-max">/ 5</span>
              </div>
              <div v-else-if="album.inQueue" class="score-queue">In Queue</div>
              <div v-else class="score-unranked">Unranked</div>

              <div class="score-progress">
                <span v-if="album.inQueue">Haven't listened yet</span>
                <span v-else-if="album.ratedCount > 12">
                  Top 12 of {{ album.ratedCount }} rated ({{ album.trackCount }} songs)
                </span>
                <span v-else-if="album.trackCount > 0">
                  {{ album.ratedCount }} of {{ album.trackCount }} songs rated
                </span>
                <span v-else>No tracks listed</span>
              </div>
            </div>

            <button
              v-if="!IS_STATIC_SITE && album.inQueue"
              class="btn-ghost"
              :disabled="togglingQueue"
              @click="handleToggleQueue"
            >
              ✓ Mark as Listened
            </button>
            <button
              v-else-if="!IS_STATIC_SITE && album.averageRating === null"
              class="btn-ghost"
              :disabled="togglingQueue"
              @click="handleToggleQueue"
            >
              Move to Queue
            </button>

            <button
              v-if="!IS_STATIC_SITE && eligibleTrackCount >= 2"
              class="btn-battle"
              @click="showBattleModal = true"
            >
              ⚔ {{ hasBattleRanking ? 'New Song Battle' : 'Song Battle' }}
            </button>
          </div>
        </div>
      </section>

      <p v-if="ratingError" class="error-banner">{{ ratingError }}</p>

      <section class="tracks-section">
        <div class="tracks-header">
          <div>
            <h2>Tracklist</h2>
            <p v-if="!IS_STATIC_SITE && sortBy === 'rating' && hasTiedRatings" class="reorder-hint">
              Drag songs with the same rating to fine-tune their order.
            </p>
            <p v-else-if="sortBy === 'battle'" class="reorder-hint">
              Sorted by your saved Elo song battle (separate from your 1–5 ratings).
            </p>
          </div>

          <div v-if="showSortToggle" class="sort-toggle" role="group" aria-label="Sort tracklist">
            <button
              class="sort-btn"
              :class="{ active: sortBy === 'order' }"
              @click="sortBy = 'order'"
            >
              Track Order
            </button>
            <button
              v-if="!IS_STATIC_SITE || hasAnyRatedTracks"
              class="sort-btn"
              :class="{ active: sortBy === 'rating' }"
              @click="sortBy = 'rating'"
            >
              By Rating
            </button>
            <button
              v-if="hasBattleRanking"
              class="sort-btn"
              :class="{ active: sortBy === 'battle' }"
              @click="sortBy = 'battle'"
            >
              Battle Ranking
            </button>
          </div>
        </div>

        <div v-if="!IS_STATIC_SITE || hasAnyRatedTracks" class="rating-legend" aria-label="Rating scale">
          <span v-for="item in RATING_CRITERIA" :key="item.value" class="legend-item">
            <span class="legend-num">{{ item.value }}</span>
            <span class="legend-label">{{ item.label }}</span>
          </span>
        </div>

        <div v-if="sortedTracks.length === 0" class="empty-tracks">
          No tracks found for this album.
        </div>

        <ol v-else class="track-list">
          <li
            v-for="track in sortedTracks"
            :key="track.id"
            class="track-row"
            :class="{
              rated: !track.isInterlude && track.rating !== null,
              interlude: track.isInterlude,
              draggable: isTrackDraggable(track),
              dragging: draggingTrackId === track.id,
              'drop-before': dragOverTrackId === track.id && dragOverPosition === 'before',
              'drop-after': dragOverTrackId === track.id && dragOverPosition === 'after',
            }"
            :draggable="isTrackDraggable(track)"
            @dragstart="handleDragStart($event, track)"
            @dragover="handleDragOver($event, track)"
            @dragleave="handleDragLeave($event, track)"
            @drop="handleDrop($event, track)"
            @dragend="resetDragState"
          >
            <span
              v-if="!IS_STATIC_SITE && sortBy === 'rating'"
              class="drag-handle"
              :class="{ visible: isTrackDraggable(track) }"
              title="Drag to reorder within this rating"
              aria-hidden="true"
            >
              ⋮⋮
            </span>

            <span v-if="sortBy === 'battle' && battleEntriesByTrackId.get(track.id)" class="battle-rank-num">
              #{{ battleEntriesByTrackId.get(track.id).rankPosition }}
            </span>
            <span v-else class="track-num">
              <template v-if="hasMultipleDiscs">{{ track.discNumber }}-</template>{{ track.trackNumber }}
            </span>

            <div class="track-title-wrap">
              <span class="track-title">{{ track.title }}</span>
              <span
                v-if="sortBy === 'battle' && battleEntriesByTrackId.get(track.id)"
                class="battle-elo-pill"
              >
                {{ battleEntriesByTrackId.get(track.id).elo }} Elo
              </span>
              <span v-else-if="track.durationMs" class="track-duration">
                {{ formatDuration(track.durationMs) }}
              </span>
            </div>

            <div v-if="!IS_STATIC_SITE" class="track-actions">
              <button
                class="interlude-btn"
                :class="{ active: track.isInterlude }"
                :title="
                  track.isInterlude
                    ? 'Marked as interlude/skit (excluded from album rating) — click to restore'
                    : 'Mark as interlude, skit, intro, or outro (excluded from album rating)'
                "
                @click="handleToggleInterlude(track)"
              >
                {{ track.isInterlude ? 'Interlude ✓' : 'Interlude' }}
              </button>

              <div
                v-if="!track.isInterlude"
                class="rating-controls star-rating"
                role="group"
                :aria-label="`Rate ${track.title}`"
                @mouseleave="clearStarHover(track.id)"
              >
                <span
                  v-for="star in 5"
                  :key="star"
                  class="star-slot"
                  :class="starFillState(track, star)"
                >
                  <svg class="star-svg star-bg" viewBox="0 0 24 24" aria-hidden="true">
                    <path
                      d="M12 2.4l2.92 5.91 6.53.95-4.72 4.6 1.11 6.5L12 17.27l-5.84 3.09 1.11-6.5-4.72-4.6 6.53-.95L12 2.4z"
                    />
                  </svg>
                  <svg class="star-svg star-fill" viewBox="0 0 24 24" aria-hidden="true">
                    <path
                      d="M12 2.4l2.92 5.91 6.53.95-4.72 4.6 1.11 6.5L12 17.27l-5.84 3.09 1.11-6.5-4.72-4.6 6.53-.95L12 2.4z"
                    />
                  </svg>
                  <button
                    type="button"
                    class="star-hit star-hit-left"
                    :aria-label="`Rate ${track.title} ${star - 0.5} out of 5`"
                    :title="ratingTooltip(star - 0.5, track.rating === star - 0.5)"
                    @mouseenter="setStarHover(track.id, star - 0.5)"
                    @focus="setStarHover(track.id, star - 0.5)"
                    @blur="clearStarHover(track.id)"
                    @click="handleRate(track, star - 0.5)"
                  />
                  <button
                    type="button"
                    class="star-hit star-hit-right"
                    :aria-label="`Rate ${track.title} ${star} out of 5`"
                    :title="ratingTooltip(star, track.rating === star)"
                    @mouseenter="setStarHover(track.id, star)"
                    @focus="setStarHover(track.id, star)"
                    @blur="clearStarHover(track.id)"
                    @click="handleRate(track, star)"
                  />
                </span>
              </div>
            </div>
            <span v-else-if="track.isInterlude" class="static-interlude-badge">Interlude</span>
            <span
              v-else-if="track.rating !== null"
              class="static-rating-badge"
              :title="ratingTooltip(track.rating)"
            >
              {{ track.rating }} <span class="static-rating-star" aria-hidden="true">★</span>
            </span>
          </li>
        </ol>
      </section>

      <SongBattleModal
        v-if="showBattleModal"
        :album="album"
        @close="showBattleModal = false"
        @saved="handleBattleSaved"
      />
    </template>
  </div>
</template>

<style scoped>
.detail-wrap {
  max-width: 920px;
  margin: 0 auto;
  padding: 2rem 1.5rem 5rem;
}

.detail-nav {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
  flex-wrap: wrap;
  margin-bottom: 2rem;
}

.delete-area {
  display: flex;
  align-items: center;
  gap: 0.6rem;
}

.confirm-text {
  font-size: 0.86rem;
  color: var(--text-secondary);
}

.danger-ghost:hover {
  border-color: rgba(184, 59, 59, 0.5);
  color: var(--danger);
}

.btn-danger {
  background: var(--danger);
  color: #fff;
  border: none;
  border-radius: 999px;
  padding: 0.48rem 0.95rem;
  font-size: 0.84rem;
  font-weight: 600;
}

.hero {
  display: grid;
  grid-template-columns: 230px 1fr;
  gap: 2.25rem;
  align-items: center;
  padding: 1.85rem;
  border-radius: 18px;
  background: linear-gradient(145deg, var(--bg-surface) 0%, var(--bg-surface-alt) 100%);
  border: 1px solid var(--border-strong);
  box-shadow: 0 12px 30px rgba(74, 46, 20, 0.12);
  margin-bottom: 2.25rem;
}

.hero-jewel {
  display: flex;
  width: 100%;
  aspect-ratio: 1.09 / 1;
  border-radius: 5px;
  overflow: hidden;
  border: 1px solid rgba(255, 255, 255, 0.5);
  box-shadow: 0 14px 28px rgba(58, 34, 14, 0.32);
}

.hero-spine {
  width: 9%;
  min-width: 14px;
  background: repeating-linear-gradient(
    to bottom,
    rgba(255, 255, 255, 0.28) 0px,
    rgba(255, 255, 255, 0.28) 1px,
    rgba(36, 28, 22, 0.72) 1px,
    rgba(36, 28, 22, 0.72) 3px
  );
  border-right: 1px solid rgba(255, 255, 255, 0.32);
}

.hero-cover-wrap {
  position: relative;
  flex: 1;
  background: #3a2d22;
}

.hero-cover {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}

.hero-placeholder {
  width: 100%;
  height: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 3rem;
  color: var(--accent);
  background: #e8d8c0;
}

.hero-sheen {
  position: absolute;
  inset: 0;
  background: linear-gradient(
    125deg,
    rgba(255, 255, 255, 0.24) 0%,
    rgba(255, 255, 255, 0.06) 35%,
    transparent 39%
  );
  pointer-events: none;
}

.hero-artist {
  font-size: 0.98rem;
  color: var(--accent);
  font-weight: 600;
  margin-bottom: 0.35rem;
}

.hero-year {
  color: var(--text-muted);
  font-weight: 500;
}

.hero-title {
  margin: 0 0 1.25rem;
  font-family: var(--font-display);
  font-size: clamp(1.65rem, 3vw, 2.3rem);
  line-height: 1.15;
  color: var(--text-primary);
}

.score-card {
  display: inline-flex;
  align-items: center;
  gap: 1.25rem;
  padding: 0.75rem 1.2rem;
  border-radius: 14px;
  background: #fffcf7;
  border: 1px solid var(--border-strong);
  box-shadow: 0 3px 10px rgba(74, 46, 20, 0.07);
}

.hero-actions-row {
  display: flex;
  align-items: center;
  gap: 0.9rem;
  flex-wrap: wrap;
}

.btn-battle {
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
  background: var(--accent-soft);
  color: var(--accent);
  border: 1px solid rgba(184, 102, 28, 0.38);
  border-radius: 14px;
  padding: 0.78rem 1.15rem;
  font-weight: 700;
  font-size: 0.9rem;
  transition: background 0.15s ease, color 0.15s ease, transform 0.15s ease, box-shadow 0.15s ease;
}

.btn-battle:hover {
  background: var(--accent);
  color: #fffaf3;
  transform: translateY(-1px);
  box-shadow: 0 6px 16px rgba(184, 102, 28, 0.25);
}

.battle-rank-num {
  width: 2rem;
  text-align: right;
  font-size: 0.86rem;
  font-weight: 700;
  color: var(--accent);
  font-variant-numeric: tabular-nums;
  flex-shrink: 0;
}

.battle-elo-pill {
  font-size: 0.74rem;
  font-weight: 700;
  color: var(--accent);
  background: var(--accent-soft);
  padding: 2px 8px;
  border-radius: 999px;
  font-variant-numeric: tabular-nums;
  flex-shrink: 0;
}

.score-main {
  display: flex;
  align-items: baseline;
  gap: 0.28rem;
}

.score-star {
  color: var(--accent-gold);
  font-size: 1.25rem;
}

.score-number {
  font-size: 1.7rem;
  font-weight: 700;
  color: var(--text-primary);
}

.score-max {
  font-size: 0.9rem;
  color: var(--text-muted);
}

.score-unranked {
  font-size: 1.05rem;
  font-weight: 600;
  color: var(--text-muted);
}

.score-queue {
  font-size: 1.05rem;
  font-weight: 700;
  color: #3b5f73;
}

.score-progress {
  font-size: 0.85rem;
  color: var(--text-secondary);
  padding-left: 1.25rem;
  border-left: 1px solid var(--border-subtle);
}

.tracks-section {
  display: flex;
  flex-direction: column;
  gap: 1rem;
}

.tracks-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
  flex-wrap: wrap;
}

.tracks-header h2 {
  margin: 0;
  font-family: var(--font-display);
  font-size: 1.4rem;
}

.reorder-hint {
  margin: 0.25rem 0 0;
  font-size: 0.82rem;
  color: var(--text-muted);
}

.rating-legend {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 0.5rem 1rem;
  padding: 0.55rem 0.95rem;
  border-radius: 10px;
  background: rgba(255, 252, 247, 0.72);
  border: 1px solid var(--border-subtle);
}

.legend-item {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  font-size: 0.8rem;
  color: var(--text-secondary);
}

.legend-num {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 20px;
  height: 20px;
  border-radius: 6px;
  background: var(--accent-soft);
  color: var(--accent);
  font-weight: 700;
  font-size: 0.75rem;
}

.legend-label {
  font-weight: 500;
}

.sort-toggle {
  display: inline-flex;
  padding: 3px;
  border-radius: 999px;
  background: rgba(255, 250, 242, 0.75);
  border: 1px solid var(--border-strong);
}

.sort-btn {
  background: transparent;
  border: none;
  color: var(--text-secondary);
  padding: 0.4rem 0.95rem;
  border-radius: 999px;
  font-size: 0.84rem;
  font-weight: 500;
  transition: background 0.15s ease, color 0.15s ease;
}

.sort-btn.active {
  background: var(--accent);
  color: #fffaf3;
  font-weight: 600;
}

.track-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}

.track-row {
  position: relative;
  display: flex;
  align-items: center;
  gap: 1rem;
  padding: 0.8rem 1.05rem;
  border-radius: 12px;
  background: var(--bg-surface);
  border: 1px solid var(--border-subtle);
  box-shadow: 0 2px 6px rgba(74, 46, 20, 0.05);
  transition: background 0.15s ease, border-color 0.15s ease, opacity 0.15s ease;
}

.track-row:hover {
  background: var(--bg-surface-hover);
  border-color: var(--border-strong);
}

.track-row.interlude {
  background: rgba(247, 241, 230, 0.55);
}

.track-row.interlude .track-title {
  color: var(--text-muted);
  font-style: italic;
}

.track-actions {
  display: flex;
  align-items: center;
  gap: 0.6rem;
  flex-shrink: 0;
}

.interlude-btn {
  background: transparent;
  border: 1px solid transparent;
  border-radius: 999px;
  padding: 0.25rem 0.6rem;
  font-size: 0.74rem;
  font-weight: 500;
  color: var(--text-muted);
  opacity: 0;
  transition: opacity 0.15s ease, color 0.15s ease, border-color 0.15s ease, background 0.15s ease;
}

.track-row:hover .interlude-btn,
.interlude-btn:focus-visible,
.interlude-btn.active {
  opacity: 1;
}

.interlude-btn:hover {
  color: var(--text-primary);
  border-color: var(--border-strong);
  background: rgba(94, 62, 32, 0.06);
}

.interlude-btn.active {
  color: var(--text-secondary);
  background: var(--bg-surface-alt);
  border-color: var(--border-strong);
  font-weight: 600;
}

.static-interlude-badge {
  font-size: 0.74rem;
  font-weight: 600;
  color: var(--text-muted);
  background: var(--bg-surface-alt);
  border: 1px solid var(--border-subtle);
  padding: 0.2rem 0.6rem;
  border-radius: 999px;
  flex-shrink: 0;
}

.track-row.draggable {
  cursor: grab;
}

.track-row.draggable:active {
  cursor: grabbing;
}

.track-row.dragging {
  opacity: 0.42;
}

.track-row.drop-before {
  box-shadow: 0 -3px 0 0 var(--accent), 0 2px 6px rgba(74, 46, 20, 0.05);
}

.track-row.drop-after {
  box-shadow: 0 3px 0 0 var(--accent), 0 2px 6px rgba(74, 46, 20, 0.05);
}

.drag-handle {
  width: 1.1rem;
  text-align: center;
  font-size: 0.9rem;
  letter-spacing: -1px;
  color: var(--text-muted);
  opacity: 0;
  user-select: none;
  flex-shrink: 0;
  transition: opacity 0.15s ease, color 0.15s ease;
}

.drag-handle.visible {
  opacity: 0.55;
}

.track-row.draggable:hover .drag-handle.visible {
  opacity: 1;
  color: var(--accent);
}

.track-num {
  width: 2rem;
  text-align: right;
  font-size: 0.84rem;
  color: var(--text-muted);
  font-variant-numeric: tabular-nums;
  flex-shrink: 0;
}

.track-title-wrap {
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: baseline;
  gap: 0.75rem;
}

.track-title {
  font-size: 0.95rem;
  font-weight: 500;
  color: var(--text-primary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.track-duration {
  font-size: 0.78rem;
  color: var(--text-muted);
  font-variant-numeric: tabular-nums;
  flex-shrink: 0;
}

.rating-controls {
  display: flex;
  align-items: center;
  gap: 0.16rem;
  flex-shrink: 0;
}

.star-slot {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 26px;
  height: 26px;
  transition: transform 0.12s ease;
}

.star-slot:hover {
  transform: scale(1.12);
}

.star-slot:has(.star-hit:focus-visible) {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
  border-radius: 4px;
}

.star-svg {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  pointer-events: none;
}

.star-bg {
  fill: #dfd0ba;
  stroke: none;
}

.star-fill {
  fill: var(--accent-gold);
  stroke: none;
  opacity: 0;
  transition: opacity 0.1s ease;
}

.star-slot.full .star-fill {
  opacity: 1;
  clip-path: inset(0 0 0 0);
}

.star-slot.half .star-fill {
  opacity: 1;
  clip-path: inset(0 50% 0 0);
}

.star-hit {
  position: absolute;
  top: 0;
  bottom: 0;
  width: 50%;
  padding: 0;
  margin: 0;
  border: none;
  background: transparent;
  cursor: pointer;
}

.star-hit:focus {
  outline: none;
}

.star-hit-left {
  left: 0;
}

.star-hit-right {
  right: 0;
}

.static-rating-badge {
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
  padding: 0.25rem 0.65rem;
  border-radius: 999px;
  background: var(--accent);
  color: #fffaf3;
  font-size: 0.82rem;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  flex-shrink: 0;
  box-shadow: 0 2px 6px rgba(184, 102, 28, 0.24);
}

.static-rating-star {
  color: #ffe2a8;
  font-size: 0.86rem;
  line-height: 1;
}

.status-msg,
.empty-tracks {
  text-align: center;
  padding: 3rem 1rem;
  color: var(--text-secondary);
}

.status-msg.error {
  color: var(--danger);
}

.error-banner {
  padding: 0.7rem 1rem;
  border-radius: 10px;
  background: rgba(184, 59, 59, 0.1);
  border: 1px solid rgba(184, 59, 59, 0.3);
  color: var(--danger);
  margin-bottom: 1.25rem;
  font-size: 0.88rem;
}

@media (max-width: 680px) {
  .hero {
    grid-template-columns: 1fr;
    text-align: center;
    justify-items: center;
  }

  .hero-jewel {
    max-width: 210px;
  }

  .track-row {
    flex-wrap: wrap;
    gap: 0.6rem;
  }

  .rating-controls {
    margin-left: auto;
  }
}
</style>
