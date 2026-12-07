<script setup>
import { computed } from 'vue'
import { RouterLink } from 'vue-router'
import { IS_STATIC_SITE } from '../api/client.js'

const props = defineProps({
  choice: {
    type: Object,
    default: null,
  },
  loading: {
    type: Boolean,
    default: false,
  },
  rerolling: {
    type: Boolean,
    default: false,
  },
})

const emit = defineEmits(['reroll', 'add-to-queue'])

const formattedDate = computed(() => {
  const now = new Date()
  return now.toLocaleDateString(undefined, {
    weekday: 'long',
    month: 'short',
    day: 'numeric',
  })
})
</script>

<template>
  <section v-if="choice && (choice.revisit || choice.queue)" class="choice-card">
    <div class="choice-header">
      <div class="choice-heading">
        <span class="choice-eyebrow">Today's Choice</span>
        <span class="choice-date">{{ formattedDate }}</span>
      </div>
      <button
        class="btn-ghost shuffle-btn"
        :disabled="rerolling || loading"
        @click="emit('reroll')"
        title="Pick two different albums for today"
      >
        ↻ {{ rerolling ? 'Shuffling…' : 'New Picks' }}
      </button>
    </div>

    <div class="choice-grid">
      <!-- Revisit Pick (Ranked + Unranked) -->
      <RouterLink
        v-if="choice.revisit"
        :to="`/album/${choice.revisit.id}`"
        class="pick-tile"
      >
        <div class="mini-jewel">
          <div class="mini-spine" aria-hidden="true"></div>
          <img
            v-if="choice.revisit.coverUrl"
            :src="choice.revisit.coverUrl"
            :alt="choice.revisit.title"
            class="mini-cover"
          />
          <div v-else class="mini-fallback">◎</div>
        </div>

        <div class="pick-info">
          <span class="pick-tag tag-revisit">Revisit</span>
          <h3 class="pick-title">{{ choice.revisit.title }}</h3>
          <p class="pick-artist">{{ choice.revisit.artist }}</p>
          <div class="pick-meta">
            <span v-if="choice.revisit.averageRating !== null" class="pick-rating">
              ★ {{ choice.revisit.averageRating.toFixed(2) }} / 5
            </span>
            <span v-else class="pick-muted">Unranked · ready to rate</span>
          </div>
        </div>
      </RouterLink>

      <div v-else class="pick-tile pick-empty">
        <div class="pick-info">
          <span class="pick-tag tag-revisit">Revisit</span>
          <p class="empty-note">Add an album to your collection to get a daily revisit pick.</p>
        </div>
      </div>

      <!-- Something New Pick (In Queue) -->
      <RouterLink
        v-if="choice.queue"
        :to="`/album/${choice.queue.id}`"
        class="pick-tile"
      >
        <div class="mini-jewel">
          <div class="mini-spine" aria-hidden="true"></div>
          <img
            v-if="choice.queue.coverUrl"
            :src="choice.queue.coverUrl"
            :alt="choice.queue.title"
            class="mini-cover"
          />
          <div v-else class="mini-fallback">◎</div>
        </div>

        <div class="pick-info">
          <span class="pick-tag tag-new">Something New</span>
          <h3 class="pick-title">{{ choice.queue.title }}</h3>
          <p class="pick-artist">{{ choice.queue.artist }}</p>
          <div class="pick-meta">
            <span class="pick-queue-note">From your queue</span>
          </div>
        </div>
      </RouterLink>

      <div v-else class="pick-tile pick-empty">
        <div class="pick-info">
          <span class="pick-tag tag-new">Something New</span>
          <p class="empty-note">Add an album to your queue to get a daily new-listen pick.</p>
          <button v-if="!IS_STATIC_SITE" class="inline-queue-btn" @click="emit('add-to-queue')">
            + Add to Queue
          </button>
        </div>
      </div>
    </div>
  </section>
</template>

<style scoped>
.choice-card {
  margin-bottom: 2.75rem;
  padding: 1.35rem 1.5rem 1.5rem;
  border-radius: 16px;
  background: linear-gradient(145deg, var(--bg-surface) 0%, var(--bg-surface-alt) 100%);
  border: 1px solid var(--border-strong);
  box-shadow: 0 10px 26px rgba(74, 46, 20, 0.11);
}

.choice-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
  flex-wrap: wrap;
  margin-bottom: 1.1rem;
}

.choice-heading {
  display: flex;
  align-items: baseline;
  gap: 0.75rem;
  flex-wrap: wrap;
}

.choice-eyebrow {
  font-family: var(--font-display);
  font-size: 1.3rem;
  font-weight: 700;
  color: var(--text-primary);
}

.choice-date {
  font-size: 0.84rem;
  color: var(--text-muted);
  font-weight: 500;
}

.shuffle-btn {
  padding: 0.38rem 0.85rem;
  font-size: 0.8rem;
}

.choice-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 1.1rem;
}

.pick-tile {
  display: flex;
  align-items: center;
  gap: 1.1rem;
  padding: 0.9rem 1.05rem;
  border-radius: 12px;
  background: #fffcf7;
  border: 1px solid var(--border-subtle);
  box-shadow: 0 3px 10px rgba(74, 46, 20, 0.06);
  transition: transform 0.16s ease, border-color 0.16s ease, box-shadow 0.16s ease;
  min-width: 0;
}

a.pick-tile:hover {
  transform: translateY(-2px);
  border-color: var(--accent);
  box-shadow: 0 8px 18px rgba(74, 46, 20, 0.12);
}

.pick-empty {
  background: rgba(255, 252, 247, 0.55);
  border-style: dashed;
}

.mini-jewel {
  display: flex;
  width: 82px;
  height: 75px;
  border-radius: 3px 4px 4px 3px;
  overflow: hidden;
  flex-shrink: 0;
  border: 1px solid rgba(255, 255, 255, 0.45);
  box-shadow: 0 6px 14px rgba(58, 34, 14, 0.25);
  background: #2b2119;
}

.mini-spine {
  width: 8px;
  flex-shrink: 0;
  background: repeating-linear-gradient(
    to bottom,
    rgba(255, 255, 255, 0.28) 0px,
    rgba(255, 255, 255, 0.28) 1px,
    rgba(36, 28, 22, 0.72) 1px,
    rgba(36, 28, 22, 0.72) 3px
  );
  border-right: 1px solid rgba(255, 255, 255, 0.25);
}

.mini-cover {
  flex: 1;
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}

.mini-fallback {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--accent);
  background: #e8d8c0;
}

.pick-info {
  flex: 1;
  min-width: 0;
}

.pick-tag {
  display: inline-block;
  font-size: 0.7rem;
  font-weight: 700;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  padding: 2px 8px;
  border-radius: 999px;
  margin-bottom: 0.35rem;
}

.tag-revisit {
  background: var(--accent-soft);
  color: var(--accent);
}

.tag-new {
  background: rgba(59, 95, 115, 0.14);
  color: #315468;
}

.pick-title {
  margin: 0;
  font-size: 1rem;
  font-weight: 700;
  color: var(--text-primary);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.pick-artist {
  margin: 0.14rem 0 0;
  font-size: 0.84rem;
  color: var(--text-secondary);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.pick-meta {
  margin-top: 0.35rem;
  font-size: 0.78rem;
}

.pick-rating {
  color: var(--accent);
  font-weight: 700;
}

.pick-muted {
  color: var(--text-muted);
  font-style: italic;
}

.pick-queue-note {
  color: #3b5f73;
  font-weight: 600;
}

.empty-note {
  margin: 0.2rem 0 0;
  font-size: 0.84rem;
  color: var(--text-secondary);
  line-height: 1.4;
}

.inline-queue-btn {
  margin-top: 0.55rem;
  background: transparent;
  border: none;
  padding: 0;
  color: var(--accent);
  font-weight: 700;
  font-size: 0.82rem;
}

.inline-queue-btn:hover {
  text-decoration: underline;
}

@media (max-width: 740px) {
  .choice-grid {
    grid-template-columns: 1fr;
  }
}
</style>
