<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { api } from '../api/client.js'
import {
  applyMatch,
  createBattleState,
  everyTrackHasPlayed,
  getSortedRankings,
  pickNextPair,
  undoLastMatch,
} from '../utils/eloBattle.js'

const props = defineProps({
  album: {
    type: Object,
    required: true,
  },
})

const emit = defineEmits(['close', 'saved'])

const eligibleTracks = computed(() => props.album.tracks.filter((t) => !t.isInterlude))

const state = ref(createBattleState(eligibleTracks.value))
const currentPair = ref(pickNextPair(state.value))
const finished = ref(false)
const saving = ref(false)
const saveError = ref('')
const savedOnce = ref(false)

const matchNumber = computed(() => state.value.history.length + 1)
const progressPercent = computed(() => {
  if (!state.value.targetMatches) return 100
  return Math.min(100, Math.round((state.value.history.length / state.value.targetMatches) * 100))
})

const canFinishEarly = computed(
  () => !finished.value && state.value.history.length >= 2 && everyTrackHasPlayed(state.value)
)

const rankings = computed(() => getSortedRankings(state.value))

async function chooseWinner(winner, loser) {
  if (finished.value || saving.value) return
  applyMatch(state.value, winner.trackId, loser.trackId)

  if (state.value.history.length >= state.value.targetMatches) {
    await finishBattle()
  } else {
    currentPair.value = pickNextPair(state.value)
  }
}

function handleUndo() {
  if (state.value.history.length === 0 || saving.value) return
  finished.value = false
  state.value = undoLastMatch(state.value)
  currentPair.value = pickNextPair(state.value)
}

async function finishBattle() {
  finished.value = true
  saving.value = true
  saveError.value = ''

  try {
    const entries = getSortedRankings(state.value).map((entry) => ({
      trackId: entry.trackId,
      elo: entry.elo,
      wins: entry.wins,
      losses: entry.losses,
    }))
    const updatedAlbum = await api.saveBattleRanking(props.album.id, entries)
    savedOnce.value = true
    emit('saved', updatedAlbum)
  } catch (err) {
    saveError.value = err.message || 'Could not save battle results.'
  } finally {
    saving.value = false
  }
}

function keepGoing() {
  state.value.targetMatches = state.value.history.length + 5
  finished.value = false
  currentPair.value = pickNextPair(state.value)
}

function startOver() {
  state.value = createBattleState(eligibleTracks.value)
  currentPair.value = pickNextPair(state.value)
  finished.value = false
  saveError.value = ''
}

function handleKeydown(event) {
  if (event.key === 'Escape') {
    emit('close')
    return
  }
  if (finished.value || !currentPair.value) return
  if (event.key === 'ArrowLeft' || event.key === '1') {
    event.preventDefault()
    chooseWinner(currentPair.value[0], currentPair.value[1])
  } else if (event.key === 'ArrowRight' || event.key === '2') {
    event.preventDefault()
    chooseWinner(currentPair.value[1], currentPair.value[0])
  }
}

onMounted(() => {
  window.addEventListener('keydown', handleKeydown)
})

onBeforeUnmount(() => {
  window.removeEventListener('keydown', handleKeydown)
})
</script>

<template>
  <div class="modal-backdrop" @click.self="emit('close')">
    <div class="modal-panel" role="dialog" aria-modal="true" aria-label="Song Battle">
      <div class="modal-header">
        <div class="album-mini">
          <img
            v-if="album.coverUrl"
            :src="album.coverUrl"
            :alt="album.title"
            class="mini-cover"
          />
          <div>
            <div class="eyebrow">Elo Song Battle</div>
            <h2>{{ album.title }}</h2>
          </div>
        </div>
        <button class="close-btn" @click="emit('close')" aria-label="Close">✕</button>
      </div>

      <!-- Active Battle View -->
      <div v-if="!finished && currentPair" class="battle-body">
        <div class="progress-wrap">
          <div class="progress-meta">
            <span>Match {{ matchNumber }} of {{ state.targetMatches }}</span>
            <span>{{ progressPercent }}%</span>
          </div>
          <div class="progress-track">
            <div class="progress-fill" :style="{ width: `${progressPercent}%` }"></div>
          </div>
        </div>

        <p class="prompt-text">Which song do you prefer?</p>

        <div class="matchup-grid">
          <button
            class="contender-card"
            @click="chooseWinner(currentPair[0], currentPair[1])"
          >
            <span class="key-badge">← or 1</span>
            <span class="contender-num">Track {{ currentPair[0].trackNumber }}</span>
            <span class="contender-title">{{ currentPair[0].title }}</span>
            <span class="contender-elo">{{ currentPair[0].elo }} Elo</span>
          </button>

          <div class="vs-pill" aria-hidden="true">VS</div>

          <button
            class="contender-card"
            @click="chooseWinner(currentPair[1], currentPair[0])"
          >
            <span class="key-badge">→ or 2</span>
            <span class="contender-num">Track {{ currentPair[1].trackNumber }}</span>
            <span class="contender-title">{{ currentPair[1].title }}</span>
            <span class="contender-elo">{{ currentPair[1].elo }} Elo</span>
          </button>
        </div>

        <div class="battle-footer">
          <button
            class="btn-ghost"
            :disabled="state.history.length === 0"
            @click="handleUndo"
          >
            ↶ Undo
          </button>

          <button
            v-if="canFinishEarly"
            class="btn-ghost"
            @click="finishBattle"
          >
            Finish &amp; See Results
          </button>
        </div>
      </div>

      <!-- Results View -->
      <div v-else class="results-body">
        <div class="results-banner">
          <div>
            <h3>Battle Ranking Ready</h3>
            <p class="results-sub">
              Saved to this album as a reference — your 1–5 ratings weren't changed.
            </p>
          </div>
          <span v-if="saving" class="save-badge">Saving…</span>
          <span v-else-if="savedOnce" class="save-badge saved">Saved ✓</span>
        </div>

        <p v-if="saveError" class="error-banner">{{ saveError }}</p>

        <ol class="ranking-list">
          <li v-for="(item, idx) in rankings" :key="item.trackId" class="ranking-row">
            <span class="rank-num" :class="{ top: idx < 3 }">#{{ idx + 1 }}</span>
            <span class="rank-title">{{ item.title }}</span>
            <span class="rank-record">{{ item.wins }}W – {{ item.losses }}L</span>
            <span class="rank-elo">{{ item.elo }} Elo</span>
          </li>
        </ol>

        <div class="results-actions">
          <div class="left-actions">
            <button class="btn-ghost" @click="keepGoing">+ 5 More Matches</button>
            <button class="btn-ghost" @click="startOver">Start Over</button>
          </div>
          <button class="btn-primary" @click="emit('close')">Done</button>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.modal-backdrop {
  position: fixed;
  inset: 0;
  background: rgba(42, 26, 12, 0.58);
  backdrop-filter: blur(6px);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 1.25rem;
  z-index: 120;
}

.modal-panel {
  width: 100%;
  max-width: 680px;
  max-height: 88vh;
  display: flex;
  flex-direction: column;
  background: var(--bg-surface);
  border: 1px solid var(--border-strong);
  border-radius: 18px;
  box-shadow: 0 24px 60px rgba(48, 28, 12, 0.34);
  overflow: hidden;
}

.modal-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 1.2rem 1.5rem;
  border-bottom: 1px solid var(--border-subtle);
}

.album-mini {
  display: flex;
  align-items: center;
  gap: 0.85rem;
}

.mini-cover {
  width: 46px;
  height: 46px;
  border-radius: 6px;
  object-fit: cover;
  border: 1px solid var(--border-strong);
}

.eyebrow {
  font-size: 0.72rem;
  text-transform: uppercase;
  letter-spacing: 0.12em;
  color: var(--accent);
  font-weight: 700;
}

.modal-header h2 {
  margin: 0.1rem 0 0;
  font-family: var(--font-display);
  font-size: 1.25rem;
}

.close-btn {
  background: transparent;
  border: none;
  color: var(--text-muted);
  font-size: 1.15rem;
  padding: 0.3rem 0.5rem;
  border-radius: 8px;
}

.close-btn:hover {
  color: var(--text-primary);
  background: rgba(94, 62, 32, 0.08);
}

.battle-body,
.results-body {
  padding: 1.4rem 1.5rem 1.5rem;
  display: flex;
  flex-direction: column;
  gap: 1.25rem;
  overflow-y: auto;
}

.progress-wrap {
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
}

.progress-meta {
  display: flex;
  justify-content: space-between;
  font-size: 0.8rem;
  color: var(--text-secondary);
  font-weight: 500;
}

.progress-track {
  height: 7px;
  border-radius: 999px;
  background: var(--bg-surface-alt);
  overflow: hidden;
}

.progress-fill {
  height: 100%;
  background: linear-gradient(90deg, var(--accent) 0%, var(--accent-gold) 100%);
  border-radius: 999px;
  transition: width 0.2s ease;
}

.prompt-text {
  margin: 0.2rem 0 0;
  text-align: center;
  font-family: var(--font-display);
  font-size: 1.2rem;
  color: var(--text-primary);
}

.matchup-grid {
  display: grid;
  grid-template-columns: 1fr auto 1fr;
  align-items: stretch;
  gap: 0.85rem;
}

.contender-card {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  text-align: center;
  gap: 0.45rem;
  min-height: 165px;
  padding: 1.75rem 1.15rem 1.35rem;
  border-radius: 14px;
  background: #fffcf7;
  border: 2px solid var(--border-strong);
  box-shadow: 0 6px 16px rgba(74, 46, 20, 0.08);
  transition: transform 0.14s ease, border-color 0.14s ease, box-shadow 0.14s ease, background 0.14s ease;
}

.contender-card:hover {
  transform: translateY(-3px);
  border-color: var(--accent);
  background: #ffffff;
  box-shadow: 0 12px 24px rgba(184, 102, 28, 0.16);
}

.contender-card:active {
  transform: translateY(0);
}

.key-badge {
  position: absolute;
  top: 9px;
  right: 10px;
  font-size: 0.68rem;
  color: var(--text-muted);
  background: var(--bg-surface-alt);
  padding: 2px 6px;
  border-radius: 6px;
}

.contender-num {
  font-size: 0.76rem;
  color: var(--text-muted);
  text-transform: uppercase;
  letter-spacing: 0.06em;
  font-weight: 600;
}

.contender-title {
  font-size: 1.08rem;
  font-weight: 700;
  color: var(--text-primary);
  line-height: 1.3;
}

.contender-elo {
  margin-top: 0.2rem;
  font-size: 0.78rem;
  font-weight: 600;
  color: var(--accent);
  background: var(--accent-soft);
  padding: 2px 9px;
  border-radius: 999px;
}

.vs-pill {
  align-self: center;
  font-size: 0.78rem;
  font-weight: 800;
  letter-spacing: 0.08em;
  color: var(--text-muted);
  background: var(--bg-surface-alt);
  border: 1px solid var(--border-subtle);
  border-radius: 999px;
  padding: 0.4rem 0.65rem;
}

.battle-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  margin-top: 0.25rem;
}

.battle-footer button:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

.results-banner {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 1rem;
}

.results-banner h3 {
  margin: 0;
  font-family: var(--font-display);
  font-size: 1.3rem;
}

.results-sub {
  margin: 0.2rem 0 0;
  font-size: 0.84rem;
  color: var(--text-secondary);
}

.save-badge {
  font-size: 0.78rem;
  font-weight: 600;
  padding: 0.25rem 0.7rem;
  border-radius: 999px;
  background: var(--bg-surface-alt);
  color: var(--text-secondary);
  flex-shrink: 0;
}

.save-badge.saved {
  background: rgba(46, 133, 75, 0.14);
  color: #246c3d;
}

.ranking-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
}

.ranking-row {
  display: flex;
  align-items: center;
  gap: 0.85rem;
  padding: 0.62rem 0.9rem;
  border-radius: 10px;
  background: #fffcf7;
  border: 1px solid var(--border-subtle);
}

.rank-num {
  width: 2rem;
  font-weight: 700;
  font-size: 0.88rem;
  color: var(--text-muted);
}

.rank-num.top {
  color: var(--accent);
}

.rank-title {
  flex: 1;
  min-width: 0;
  font-weight: 600;
  font-size: 0.92rem;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.rank-record {
  font-size: 0.78rem;
  color: var(--text-muted);
  font-variant-numeric: tabular-nums;
}

.rank-elo {
  font-size: 0.8rem;
  font-weight: 700;
  color: var(--accent);
  background: var(--accent-soft);
  padding: 2px 8px;
  border-radius: 999px;
  font-variant-numeric: tabular-nums;
}

.results-actions {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  flex-wrap: wrap;
  margin-top: 0.25rem;
}

.left-actions {
  display: flex;
  gap: 0.55rem;
  flex-wrap: wrap;
}

.error-banner {
  margin: 0;
  padding: 0.65rem 0.9rem;
  border-radius: 10px;
  background: rgba(184, 59, 59, 0.1);
  border: 1px solid rgba(184, 59, 59, 0.28);
  color: var(--danger);
  font-size: 0.86rem;
}

@media (max-width: 600px) {
  .matchup-grid {
    grid-template-columns: 1fr;
  }

  .contender-card {
    min-height: 115px;
  }

  .vs-pill {
    justify-self: center;
  }
}
</style>
