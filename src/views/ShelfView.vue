<script setup>
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { api, IS_STATIC_SITE } from '../api/client.js'
import CdShelf from '../components/CdShelf.vue'
import AddAlbumModal from '../components/AddAlbumModal.vue'
import TodaysChoice from '../components/TodaysChoice.vue'

const router = useRouter()

const albums = ref([])
const loading = ref(true)
const error = ref('')
const showAddModal = ref(false)
const addModalDefaultQueue = ref(false)
const recentlyAdded = ref(null)
const dailyChoice = ref(null)
const rerollingChoice = ref(false)
const showAllRanked = ref(false)
const showAllUnranked = ref(false)
const showAllQueued = ref(false)

function getLocalDateKey() {
  const now = new Date()
  const y = now.getFullYear()
  const m = String(now.getMonth() + 1).padStart(2, '0')
  const d = String(now.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

function compareByArtistThenTitle(a, b) {
  const artistCmp = a.artist.localeCompare(b.artist, undefined, { sensitivity: 'base' })
  if (artistCmp !== 0) return artistCmp
  return a.title.localeCompare(b.title, undefined, { sensitivity: 'base' })
}

const rankedAlbums = computed(() =>
  albums.value
    .filter((a) => a.averageRating !== null && a.averageRating !== undefined)
    .sort((a, b) => b.averageRating - a.averageRating || compareByArtistThenTitle(a, b))
)

const topRankedAlbums = computed(() =>
  rankedAlbums.value.filter((a) => a.averageRating >= 4)
)

const lowerRankedAlbums = computed(() =>
  rankedAlbums.value.filter((a) => a.averageRating < 4)
)

const hasHiddenRankedAlbums = computed(
  () =>
    !showAllRanked.value &&
    topRankedAlbums.value.length > 0 &&
    lowerRankedAlbums.value.length > 0
)

const displayedRankedAlbums = computed(() =>
  hasHiddenRankedAlbums.value ? topRankedAlbums.value : rankedAlbums.value
)

const unrankedAlbums = computed(() =>
  albums.value
    .filter((a) => (a.averageRating === null || a.averageRating === undefined) && !a.inQueue)
    .sort(compareByArtistThenTitle)
)

const queuedAlbums = computed(() =>
  albums.value
    .filter((a) => (a.averageRating === null || a.averageRating === undefined) && a.inQueue)
    .sort(compareByArtistThenTitle)
)

function openAddModal(inQueue = false) {
  addModalDefaultQueue.value = inQueue
  showAddModal.value = true
}

async function loadDailyChoice() {
  try {
    dailyChoice.value = await api.getDailyChoice(getLocalDateKey())
  } catch {
    // Non-critical if daily choice fails
  }
}

async function handleRerollChoice() {
  if (rerollingChoice.value) return
  rerollingChoice.value = true
  try {
    dailyChoice.value = await api.rerollDailyChoice(getLocalDateKey())
  } finally {
    rerollingChoice.value = false
  }
}

async function loadAlbums() {
  loading.value = true
  error.value = ''
  try {
    const [albumList, choice] = await Promise.all([
      api.listAlbums(),
      IS_STATIC_SITE ? Promise.resolve(null) : api.getDailyChoice(getLocalDateKey()).catch(() => null),
    ])
    albums.value = albumList
    dailyChoice.value = choice
  } catch (err) {
    error.value = err.message || 'Could not load your collection.'
  } finally {
    loading.value = false
  }
}

function handleAlbumAdded(album) {
  albums.value = [...albums.value, album]
  recentlyAdded.value = album
  if ((album.inQueue && !dailyChoice.value?.queue) || (!album.inQueue && !dailyChoice.value?.revisit)) {
    loadDailyChoice()
  }
}

function openRecentlyAdded() {
  if (!recentlyAdded.value) return
  const id = recentlyAdded.value.id
  showAddModal.value = false
  router.push(`/album/${id}`)
}

onMounted(loadAlbums)
</script>

<template>
  <div class="page-wrap">
    <header class="top-bar">
      <div class="brand">
        <div class="brand-eyebrow">Personal Music Collection</div>
        <h1>My Virtual CD Collection</h1>
      </div>

      <div class="header-actions">
        <div v-if="!loading && albums.length" class="stats-pill">
          <span>{{ albums.length }} {{ albums.length === 1 ? 'album' : 'albums' }}</span>
          <span class="dot">·</span>
          <span>{{ rankedAlbums.length }} ranked</span>
          <template v-if="queuedAlbums.length">
            <span class="dot">·</span>
            <span>{{ queuedAlbums.length }} in queue</span>
          </template>
        </div>
        <button v-if="!IS_STATIC_SITE" class="btn-primary" @click="openAddModal(false)">
          <span>+</span> Add Album
        </button>
      </div>
    </header>

    <div v-if="recentlyAdded" class="added-toast">
      <span>
        Added <strong>{{ recentlyAdded.title }}</strong> to
        {{ recentlyAdded.inQueue ? 'your Listening Queue' : 'your Unranked shelf' }}.
      </span>
      <div class="toast-actions">
        <button class="toast-link" @click="openRecentlyAdded">
          {{ recentlyAdded.inQueue ? 'View album →' : 'Rate songs now →' }}
        </button>
        <button class="toast-dismiss" @click="recentlyAdded = null" aria-label="Dismiss">✕</button>
      </div>
    </div>

    <div v-if="error" class="error-box">
      <p>{{ error }}</p>
      <button class="btn-ghost" @click="loadAlbums">Try Again</button>
    </div>

    <div v-else-if="loading" class="empty-state">
      <p>Loading your shelf…</p>
    </div>

    <div v-else-if="albums.length === 0" class="empty-state">
      <div class="empty-disc">◎</div>
      <h2>Your shelf is empty</h2>
      <p>
        Add your first album by searching its name — we'll pull the cover art and tracklist so you
        can start rating songs.
      </p>
      <button class="btn-primary" @click="openAddModal(false)">+ Add Your First Album</button>
    </div>

    <main v-else class="shelves-container">
      <TodaysChoice
        v-if="!IS_STATIC_SITE"
        :choice="dailyChoice"
        :rerolling="rerollingChoice"
        @reroll="handleRerollChoice"
        @add-to-queue="openAddModal(true)"
      />

      <!-- Ranked Shelf -->
      <section v-if="rankedAlbums.length > 0" class="shelf-section">
        <div class="section-header">
          <h2>Ranked Collection</h2>
          <div class="section-header-right">
            <span class="section-meta">Highest rated first</span>
            <button
              v-if="showAllRanked && topRankedAlbums.length > 0 && lowerRankedAlbums.length > 0"
              type="button"
              class="show-less-btn"
              @click="showAllRanked = false"
            >
              Show 4.00+ only
            </button>
          </div>
        </div>
        <CdShelf
          :albums="displayedRankedAlbums"
          :show-ranks="true"
          :has-more="hasHiddenRankedAlbums"
          @show-more="showAllRanked = true"
        />
      </section>

      <!-- Unranked Shelf -->
      <section v-if="unrankedAlbums.length > 0" class="shelf-section">
        <div class="section-header">
          <h2>Unranked</h2>
          <div class="section-header-right">
            <span class="section-meta">Click an album to rate its songs</span>
            <button
              v-if="showAllUnranked"
              type="button"
              class="show-less-btn"
              @click="showAllUnranked = false"
            >
              Show less
            </button>
          </div>
        </div>
        <CdShelf
          :albums="unrankedAlbums"
          :show-ranks="false"
          :max-rows="showAllUnranked ? null : 1"
          @show-more="showAllUnranked = true"
        />
      </section>

      <!-- Listening Queue / Wishlist Shelf -->
      <section v-if="!IS_STATIC_SITE || queuedAlbums.length > 0" class="shelf-section">
        <div class="section-header">
          <div>
            <h2>In Queue</h2>
            <span class="section-meta">Albums you haven't listened to yet</span>
          </div>
          <div class="section-header-right">
            <button
              v-if="showAllQueued"
              type="button"
              class="show-less-btn"
              @click="showAllQueued = false"
            >
              Show less
            </button>
            <button v-if="!IS_STATIC_SITE" class="btn-ghost" @click="openAddModal(true)">
              + Add to Queue
            </button>
          </div>
        </div>

        <CdShelf
          v-if="queuedAlbums.length > 0"
          :albums="queuedAlbums"
          :show-ranks="false"
          :max-rows="showAllQueued ? null : 1"
          @show-more="showAllQueued = true"
        />
        <div v-else class="queue-empty">
          No albums in your queue yet. Use <strong>+ Add to Queue</strong> to save albums you want to listen to later.
        </div>
      </section>
    </main>

    <AddAlbumModal
      v-if="showAddModal"
      :default-in-queue="addModalDefaultQueue"
      @close="showAddModal = false"
      @added="handleAlbumAdded"
    />
  </div>
</template>

<style scoped>
.page-wrap {
  max-width: 1200px;
  margin: 0 auto;
  padding: 2.25rem 1.5rem 5rem;
}

.top-bar {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 1.5rem;
  flex-wrap: wrap;
  padding-bottom: 1.5rem;
  border-bottom: 1px solid var(--border-strong);
  margin-bottom: 2.25rem;
}

.brand-eyebrow {
  font-size: 0.76rem;
  letter-spacing: 0.14em;
  text-transform: uppercase;
  color: var(--accent);
  font-weight: 700;
  margin-bottom: 0.25rem;
}

.brand h1 {
  margin: 0;
  font-family: var(--font-display);
  font-size: clamp(1.95rem, 3.5vw, 2.65rem);
  font-weight: 700;
  letter-spacing: -0.01em;
  color: var(--text-primary);
}

.header-actions {
  display: flex;
  align-items: center;
  gap: 0.9rem;
  flex-wrap: wrap;
}

.stats-pill {
  display: inline-flex;
  align-items: center;
  gap: 0.5rem;
  padding: 0.45rem 0.95rem;
  border-radius: 999px;
  background: rgba(255, 250, 242, 0.72);
  border: 1px solid var(--border-strong);
  color: var(--text-secondary);
  font-size: 0.84rem;
  font-weight: 500;
}

.dot {
  opacity: 0.45;
}

.added-toast {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
  flex-wrap: wrap;
  margin-bottom: 2rem;
  padding: 0.85rem 1.15rem;
  border-radius: 12px;
  background: var(--bg-surface);
  border: 1px solid rgba(184, 102, 28, 0.35);
  box-shadow: 0 6px 18px rgba(84, 52, 22, 0.1);
  font-size: 0.9rem;
}

.toast-actions {
  display: flex;
  align-items: center;
  gap: 0.75rem;
}

.toast-link {
  background: none;
  border: none;
  color: var(--accent);
  font-weight: 700;
  font-size: 0.88rem;
  padding: 0;
}

.toast-link:hover {
  text-decoration: underline;
}

.toast-dismiss {
  background: none;
  border: none;
  color: var(--text-muted);
  font-size: 0.95rem;
}

.shelves-container {
  display: flex;
  flex-direction: column;
  gap: 3rem;
}

.shelf-section {
  display: flex;
  flex-direction: column;
  gap: 1rem;
}

.section-header {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 1rem;
  padding: 0 0.25rem;
}

.section-header h2 {
  margin: 0;
  font-family: var(--font-display);
  font-size: 1.4rem;
  font-weight: 700;
  color: var(--text-primary);
}

.section-meta {
  font-size: 0.85rem;
  color: var(--text-secondary);
}

.section-header-right {
  display: flex;
  align-items: baseline;
  gap: 0.85rem;
}

.show-less-btn {
  background: none;
  border: none;
  padding: 0;
  font-size: 0.82rem;
  font-weight: 600;
  color: var(--accent);
  cursor: pointer;
}

.show-less-btn:hover {
  text-decoration: underline;
}

.queue-empty {
  padding: 1.5rem 1.25rem;
  border-radius: 14px;
  text-align: center;
  font-size: 0.88rem;
  color: var(--text-secondary);
  background: rgba(255, 250, 242, 0.55);
  border: 1px dashed var(--border-strong);
}

.empty-state {
  text-align: center;
  max-width: 460px;
  margin: 4rem auto;
  padding: 2.5rem 1.75rem;
  border-radius: 18px;
  background: var(--bg-surface);
  border: 1px solid var(--border-strong);
  box-shadow: 0 12px 30px rgba(74, 46, 20, 0.1);
}

.empty-disc {
  font-size: 3rem;
  color: var(--accent);
  margin-bottom: 0.5rem;
}

.empty-state h2 {
  margin: 0 0 0.6rem;
  font-family: var(--font-display);
  font-size: 1.5rem;
}

.empty-state p {
  margin: 0 0 1.5rem;
  color: var(--text-secondary);
  line-height: 1.55;
  font-size: 0.94rem;
}

.error-box {
  text-align: center;
  padding: 2rem;
  color: var(--danger);
}
</style>
