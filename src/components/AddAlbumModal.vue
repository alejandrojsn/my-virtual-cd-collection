<script setup>
import { nextTick, onMounted, ref, watch } from 'vue'
import { api } from '../api/client.js'

const props = defineProps({
  defaultInQueue: {
    type: Boolean,
    default: false,
  },
})

const emit = defineEmits(['close', 'added'])

const activeTab = ref('search')
const addToQueue = ref(props.defaultInQueue)
const query = ref('')
const results = ref([])
const searching = ref(false)
const searchError = ref('')
const hasSearched = ref(false)
const addingId = ref(null)
const actionError = ref('')
const searchInputRef = ref(null)

// Manual fallback state
const manualTitle = ref('')
const manualArtist = ref('')
const manualYear = ref('')
const manualCoverUrl = ref('')
const manualTracksText = ref('')
const savingManual = ref(false)

let debounceTimer = null

onMounted(() => {
  nextTick(() => {
    searchInputRef.value?.focus()
  })
})

watch(query, (val) => {
  clearTimeout(debounceTimer)
  actionError.value = ''
  const trimmed = val.trim()
  if (!trimmed) {
    results.value = []
    hasSearched.value = false
    searchError.value = ''
    return
  }
  debounceTimer = setTimeout(() => {
    runSearch()
  }, 380)
})

async function runSearch() {
  const trimmed = query.value.trim()
  if (!trimmed) return

  searching.value = true
  searchError.value = ''
  try {
    results.value = await api.searchAlbums(trimmed)
    hasSearched.value = true
  } catch (err) {
    searchError.value = err.message || 'Search failed. Please try again.'
  } finally {
    searching.value = false
  }
}

async function handleAdd(item) {
  if (item.alreadyAdded || addingId.value) return
  addingId.value = item.collectionId
  actionError.value = ''
  try {
    const album = await api.addAlbumByCollectionId(item.collectionId, addToQueue.value)
    item.alreadyAdded = true
    emit('added', album)
  } catch (err) {
    actionError.value = err.message || 'Could not add album.'
  } finally {
    addingId.value = null
  }
}

async function handleManualSubmit() {
  if (!manualTitle.value.trim() || !manualArtist.value.trim()) {
    actionError.value = 'Please enter both album title and artist.'
    return
  }

  savingManual.value = true
  actionError.value = ''
  try {
    const tracks = manualTracksText.value
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean)

    const album = await api.addAlbumManual({
      title: manualTitle.value.trim(),
      artist: manualArtist.value.trim(),
      releaseYear: manualYear.value ? Number(manualYear.value) : null,
      coverUrl: manualCoverUrl.value.trim() || null,
      tracks,
      inQueue: addToQueue.value,
    })
    emit('added', album)
  } catch (err) {
    actionError.value = err.message || 'Could not save album.'
  } finally {
    savingManual.value = false
  }
}
</script>

<template>
  <div class="modal-backdrop" @click.self="emit('close')">
    <div class="modal-panel" role="dialog" aria-modal="true" aria-label="Add Album">
      <div class="modal-header">
        <div>
          <h2>Add an Album</h2>
          <p class="modal-subtitle">Search to automatically load the cover &amp; tracklist.</p>
        </div>
        <button class="close-btn" @click="emit('close')" aria-label="Close">✕</button>
      </div>

      <div class="tab-bar">
        <div class="tab-group">
          <button
            class="tab-btn"
            :class="{ active: activeTab === 'search' }"
            @click="activeTab = 'search'"
          >
            Search Catalog
          </button>
          <button
            class="tab-btn"
            :class="{ active: activeTab === 'manual' }"
            @click="activeTab = 'manual'"
          >
            Add Manually
          </button>
        </div>

        <div class="dest-toggle" role="group" aria-label="Destination">
          <button
            type="button"
            class="dest-btn"
            :class="{ active: !addToQueue }"
            @click="addToQueue = false"
          >
            Unranked
          </button>
          <button
            type="button"
            class="dest-btn"
            :class="{ active: addToQueue }"
            @click="addToQueue = true"
          >
            In Queue
          </button>
        </div>
      </div>

      <p v-if="actionError" class="error-banner">{{ actionError }}</p>

      <!-- Search Tab -->
      <div v-if="activeTab === 'search'" class="modal-body">
        <form class="search-form" @submit.prevent="runSearch">
          <input
            ref="searchInputRef"
            v-model="query"
            type="text"
            class="search-input"
            placeholder="e.g. The New Abnormal, In Rainbows, Blonde..."
          />
          <button type="submit" class="btn-primary search-btn" :disabled="searching || !query.trim()">
            {{ searching ? 'Searching…' : 'Search' }}
          </button>
        </form>

        <p v-if="searchError" class="error-banner">{{ searchError }}</p>

        <div class="results-list">
          <div v-if="searching && !results.length" class="state-msg">
            Looking up albums…
          </div>

          <div v-else-if="hasSearched && !results.length" class="state-msg">
            No albums found for "{{ query }}". Try another spelling or use <strong>Add Manually</strong>.
          </div>

          <div v-else-if="!hasSearched" class="state-msg">
            Type an album name or artist above to search.
          </div>

          <div
            v-for="item in results"
            :key="item.collectionId"
            class="result-row"
          >
            <img
              v-if="item.coverUrl"
              :src="item.coverUrl"
              :alt="item.title"
              class="result-cover"
            />
            <div v-else class="result-cover result-cover-fallback">◎</div>

            <div class="result-info">
              <div class="result-title">{{ item.title }}</div>
              <div class="result-sub">
                {{ item.artist }}
                <span v-if="item.releaseYear"> · {{ item.releaseYear }}</span>
                <span v-if="item.trackCount"> · {{ item.trackCount }} tracks</span>
              </div>
            </div>

            <button
              class="result-add-btn"
              :class="{ added: item.alreadyAdded }"
              :disabled="item.alreadyAdded || addingId === item.collectionId"
              @click="handleAdd(item)"
            >
              <template v-if="item.alreadyAdded">Added ✓</template>
              <template v-else-if="addingId === item.collectionId">Adding…</template>
              <template v-else>{{ addToQueue ? '+ Queue' : '+ Add' }}</template>
            </button>
          </div>
        </div>
      </div>

      <!-- Manual Tab -->
      <form v-else class="modal-body manual-form" @submit.prevent="handleManualSubmit">
        <div class="field-row">
          <label class="field">
            <span>Album Title *</span>
            <input v-model="manualTitle" type="text" required placeholder="The New Abnormal" />
          </label>
          <label class="field">
            <span>Artist *</span>
            <input v-model="manualArtist" type="text" required placeholder="The Strokes" />
          </label>
        </div>

        <div class="field-row">
          <label class="field">
            <span>Release Year</span>
            <input v-model="manualYear" type="number" min="1900" max="2100" placeholder="2020" />
          </label>
          <label class="field">
            <span>Cover Image URL</span>
            <input v-model="manualCoverUrl" type="url" placeholder="https://..." />
          </label>
        </div>

        <label class="field">
          <span>Tracklist (one song per line)</span>
          <textarea
            v-model="manualTracksText"
            rows="5"
            placeholder="The Adults Are Talking&#10;Selfless&#10;Brooklyn Bridge to Chorus"
          ></textarea>
        </label>

        <div class="manual-actions">
          <button type="button" class="btn-ghost" @click="emit('close')">Cancel</button>
          <button type="submit" class="btn-primary" :disabled="savingManual">
            {{ savingManual ? 'Saving…' : addToQueue ? 'Add to Queue' : 'Add to Shelf' }}
          </button>
        </div>
      </form>
    </div>
  </div>
</template>

<style scoped>
.modal-backdrop {
  position: fixed;
  inset: 0;
  background: rgba(42, 26, 12, 0.55);
  backdrop-filter: blur(5px);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 1.25rem;
  z-index: 100;
}

.modal-panel {
  width: 100%;
  max-width: 620px;
  max-height: 85vh;
  display: flex;
  flex-direction: column;
  background: var(--bg-surface);
  border: 1px solid var(--border-strong);
  border-radius: 18px;
  box-shadow: 0 24px 60px rgba(48, 28, 12, 0.32);
  overflow: hidden;
}

.modal-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  padding: 1.35rem 1.5rem 0.9rem;
}

.modal-header h2 {
  margin: 0;
  font-family: var(--font-display);
  font-size: 1.45rem;
  color: var(--text-primary);
}

.modal-subtitle {
  margin: 0.25rem 0 0;
  font-size: 0.86rem;
  color: var(--text-secondary);
}

.close-btn {
  background: transparent;
  border: none;
  color: var(--text-muted);
  font-size: 1.15rem;
  padding: 0.25rem 0.45rem;
  border-radius: 8px;
}

.close-btn:hover {
  color: var(--text-primary);
  background: rgba(94, 62, 32, 0.08);
}

.tab-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 0.65rem;
  padding: 0 1.5rem 0.9rem;
  border-bottom: 1px solid var(--border-subtle);
}

.tab-group {
  display: flex;
  gap: 0.45rem;
}

.dest-toggle {
  display: inline-flex;
  padding: 2px;
  border-radius: 999px;
  background: var(--bg-surface-alt);
  border: 1px solid var(--border-subtle);
}

.dest-btn {
  background: transparent;
  border: none;
  color: var(--text-secondary);
  padding: 0.3rem 0.75rem;
  border-radius: 999px;
  font-size: 0.78rem;
  font-weight: 500;
}

.dest-btn.active {
  background: #fffcf7;
  color: var(--text-primary);
  font-weight: 600;
  box-shadow: 0 1px 4px rgba(74, 46, 20, 0.14);
}

.tab-btn {
  background: transparent;
  border: 1px solid transparent;
  color: var(--text-secondary);
  padding: 0.4rem 0.9rem;
  border-radius: 999px;
  font-size: 0.84rem;
  font-weight: 500;
}

.tab-btn.active {
  background: var(--accent-soft);
  border-color: rgba(184, 102, 28, 0.35);
  color: var(--accent);
  font-weight: 600;
}

.modal-body {
  padding: 1.15rem 1.5rem 1.5rem;
  display: flex;
  flex-direction: column;
  gap: 1rem;
  overflow-y: auto;
}

.search-form {
  display: flex;
  gap: 0.6rem;
}

.search-input,
.field input,
.field textarea {
  width: 100%;
  background: #fffcf7;
  border: 1px solid var(--border-strong);
  border-radius: 10px;
  padding: 0.7rem 0.95rem;
  color: var(--text-primary);
  font-family: inherit;
  font-size: 0.94rem;
  outline: none;
}

.search-input:focus,
.field input:focus,
.field textarea:focus {
  border-color: var(--accent);
  box-shadow: 0 0 0 3px rgba(184, 102, 28, 0.14);
}

.search-btn {
  flex-shrink: 0;
}

.error-banner {
  margin: 0.5rem 1.5rem 0;
  padding: 0.65rem 0.9rem;
  border-radius: 10px;
  background: rgba(184, 59, 59, 0.1);
  border: 1px solid rgba(184, 59, 59, 0.28);
  color: var(--danger);
  font-size: 0.86rem;
}

.modal-body .error-banner {
  margin: 0;
}

.results-list {
  display: flex;
  flex-direction: column;
  gap: 0.55rem;
  min-height: 180px;
}

.state-msg {
  text-align: center;
  color: var(--text-muted);
  padding: 2.5rem 1rem;
  font-size: 0.9rem;
}

.result-row {
  display: flex;
  align-items: center;
  gap: 0.85rem;
  padding: 0.55rem 0.65rem;
  border-radius: 10px;
  background: #fffcf7;
  border: 1px solid var(--border-subtle);
  transition: background 0.15s ease, border-color 0.15s ease;
}

.result-row:hover {
  background: #ffffff;
  border-color: var(--border-strong);
}

.result-cover {
  width: 52px;
  height: 52px;
  border-radius: 6px;
  object-fit: cover;
  flex-shrink: 0;
  background: var(--bg-surface-alt);
}

.result-cover-fallback {
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--accent);
}

.result-info {
  flex: 1;
  min-width: 0;
}

.result-title {
  font-weight: 600;
  font-size: 0.92rem;
  color: var(--text-primary);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.result-sub {
  margin-top: 0.18rem;
  font-size: 0.8rem;
  color: var(--text-secondary);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.result-add-btn {
  flex-shrink: 0;
  background: var(--accent-soft);
  color: var(--accent);
  border: 1px solid rgba(184, 102, 28, 0.35);
  border-radius: 999px;
  padding: 0.42rem 0.9rem;
  font-size: 0.82rem;
  font-weight: 600;
  transition: background 0.15s ease, color 0.15s ease;
}

.result-add-btn:hover:not(:disabled) {
  background: var(--accent);
  color: #fffaf3;
}

.result-add-btn.added {
  background: rgba(46, 133, 75, 0.12);
  border-color: rgba(46, 133, 75, 0.32);
  color: #246c3d;
  cursor: default;
}

.result-add-btn:disabled:not(.added) {
  opacity: 0.6;
  cursor: wait;
}

.manual-form {
  gap: 0.9rem;
}

.field-row {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 0.85rem;
}

.field {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
}

.field span {
  font-size: 0.8rem;
  color: var(--text-secondary);
  font-weight: 500;
}

.manual-actions {
  display: flex;
  justify-content: flex-end;
  gap: 0.65rem;
  margin-top: 0.25rem;
}

@media (max-width: 560px) {
  .field-row {
    grid-template-columns: 1fr;
  }
}
</style>
