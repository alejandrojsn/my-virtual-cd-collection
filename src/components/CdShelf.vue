<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { RouterLink, useRouter } from 'vue-router'
import CdCard from './CdCard.vue'
import { startCdOpen } from '../utils/cdOpenTransition.js'

const router = useRouter()

const props = defineProps({
  albums: {
    type: Array,
    required: true,
  },
  showRanks: {
    type: Boolean,
    default: false,
  },
  maxRows: {
    type: Number,
    default: null,
  },
  hasMore: {
    type: Boolean,
    default: false,
  },
})

const emit = defineEmits(['show-more'])

const containerRef = ref(null)
const itemsPerRow = ref(4)

let observer = null

function updateColumns(width) {
  if (width >= 1040) {
    itemsPerRow.value = 5
  } else if (width >= 780) {
    itemsPerRow.value = 4
  } else if (width >= 540) {
    itemsPerRow.value = 3
  } else {
    itemsPerRow.value = 2
  }
}

onMounted(() => {
  if (!containerRef.value) return
  updateColumns(containerRef.value.clientWidth)
  observer = new ResizeObserver((entries) => {
    for (const entry of entries) {
      updateColumns(entry.contentRect.width)
    }
  })
  observer.observe(containerRef.value)
})

onBeforeUnmount(() => {
  if (observer) observer.disconnect()
})

const shelfRows = computed(() => {
  const rows = []
  const perRow = itemsPerRow.value
  for (let i = 0; i < props.albums.length; i += perRow) {
    rows.push({
      startIndex: i,
      items: props.albums.slice(i, i + perRow),
    })
  }
  return rows
})

const visibleRows = computed(() =>
  props.maxRows ? shelfRows.value.slice(0, props.maxRows) : shelfRows.value
)

const showMoreFooter = computed(
  () => props.hasMore || (props.maxRows !== null && shelfRows.value.length > props.maxRows)
)

function formatScore(avg) {
  if (avg === null || avg === undefined) return null
  return avg.toFixed(2)
}

function handleLabelClick(event, album) {
  if (
    event.defaultPrevented ||
    event.button !== 0 ||
    event.metaKey ||
    event.ctrlKey ||
    event.shiftKey ||
    event.altKey
  ) {
    return
  }
  event.preventDefault()
  const caseEl = containerRef.value?.querySelector(`.jewel-case[data-album-id="${album.id}"]`) || null
  startCdOpen(album, caseEl, router)
}
</script>

<template>
  <div ref="containerRef" class="bookcase" :class="{ 'has-footer': showMoreFooter || Boolean($slots.footer) }">
    <div
      v-for="(row, rowIdx) in visibleRows"
      :key="row.startIndex"
      class="shelf-bay"
      :class="{ 'last-bay': rowIdx === visibleRows.length - 1 }"
    >
      <!-- Recessed sunlit oak back panel with CDs standing on the shelf -->
      <div class="bay-interior">
        <div
          class="shelf-cds"
          :style="{ gridTemplateColumns: `repeat(${itemsPerRow}, minmax(0, 1fr))` }"
        >
          <CdCard
            v-for="(album, idx) in row.items"
            :key="album.id"
            :album="album"
            :rank="showRanks ? row.startIndex + idx + 1 : null"
          />
        </div>
      </div>

      <!-- Classic honey-oak shelf plank (angled top surface + front lip) -->
      <div class="wood-plank" aria-hidden="true">
        <div class="wood-top-surface"></div>
        <div class="wood-front-edge"></div>
      </div>

      <!-- Clean minimal shelf labels aligned beneath each CD -->
      <div
        class="shelf-labels"
        :style="{ gridTemplateColumns: `repeat(${itemsPerRow}, minmax(0, 1fr))` }"
      >
        <RouterLink
          v-for="album in row.items"
          :key="`label-${album.id}`"
          v-slot="{ href }"
          custom
          :to="`/album/${album.id}`"
        >
          <a :href="href" class="shelf-label" @click="handleLabelClick($event, album)">
            <div class="label-title" :title="album.title">{{ album.title }}</div>
            <div class="label-artist" :title="album.artist">{{ album.artist }}</div>
            <div class="label-rating">
              <span v-if="formatScore(album.averageRating)" class="label-score">
                ★ <strong>{{ formatScore(album.averageRating) }}</strong>
                <span v-if="album.trackCount" class="label-progress">
                  ({{ album.ratedCount }}/{{ album.trackCount }})
                </span>
              </span>
              <span v-else-if="album.inQueue" class="label-queue">In Queue</span>
              <span v-else class="label-unranked">Unranked</span>
            </div>
          </a>
        </RouterLink>
      </div>
    </div>

    <slot name="footer" />

    <div v-if="showMoreFooter" class="shelf-show-more-wrap">
      <button type="button" class="shelf-show-more-btn" @click="emit('show-more')">
        <span>Show more</span>
        <svg class="show-more-chevron" viewBox="0 0 16 16" aria-hidden="true">
          <path
            d="M3.5 5.75L8 10.25L12.5 5.75"
            fill="none"
            stroke="currentColor"
            stroke-width="1.8"
            stroke-linecap="round"
            stroke-linejoin="round"
          />
        </svg>
      </button>
    </div>
  </div>
</template>

<style scoped>
/* Modern warm-oak cabinet inspired by Apple's classic wooden bookshelf */
.bookcase {
  position: relative;
  border-radius: 14px;
  overflow: hidden;
  border: 10px solid var(--oak-frame);
  border-top-color: #b78958;
  border-bottom-color: var(--oak-frame-dark);
  background: var(--oak-back-bottom);
  box-shadow:
    0 18px 40px rgba(74, 46, 20, 0.24),
    0 4px 10px rgba(74, 46, 20, 0.16),
    inset 0 0 0 1px rgba(255, 236, 205, 0.25);
}

.shelf-bay {
  position: relative;
  display: flex;
  flex-direction: column;
  content-visibility: auto;
  contain-intrinsic-size: auto 330px;
}

.bay-interior {
  position: relative;
  padding: 1.75rem 1.75rem 0;
  /* Warm honey oak back panel with subtle horizontal wood grain & soft top shadow */
  background:
    linear-gradient(180deg, rgba(64, 38, 15, 0.26) 0%, rgba(64, 38, 15, 0.04) 22%, transparent 45%),
    repeating-linear-gradient(
      90deg,
      rgba(255, 240, 215, 0.03) 0px,
      rgba(255, 240, 215, 0.03) 2px,
      rgba(88, 52, 20, 0.035) 2px,
      rgba(88, 52, 20, 0.035) 7px
    ),
    linear-gradient(180deg, var(--oak-back-top) 0%, var(--oak-back-bottom) 100%);
}

.shelf-cds {
  display: grid;
  gap: 1.6rem;
  align-items: end;
  position: relative;
  z-index: 2;
  /* Pull the CDs slightly down so they visibly sit ON the top wood surface */
  margin-bottom: -10px;
}

/* Tactile light-oak shelf plank */
.wood-plank {
  position: relative;
  z-index: 1;
}

.wood-top-surface {
  height: 18px;
  background:
    repeating-linear-gradient(
      90deg,
      rgba(255, 248, 232, 0.08) 0px,
      rgba(255, 248, 232, 0.08) 3px,
      rgba(130, 82, 36, 0.05) 3px,
      rgba(130, 82, 36, 0.05) 11px
    ),
    linear-gradient(180deg, var(--oak-plank-top-deep) 0%, var(--oak-plank-top) 100%);
  border-top: 1px solid rgba(120, 74, 30, 0.25);
}

.wood-front-edge {
  height: 18px;
  background:
    repeating-linear-gradient(
      90deg,
      rgba(255, 240, 212, 0.06) 0px,
      rgba(255, 240, 212, 0.06) 4px,
      rgba(90, 54, 22, 0.07) 4px,
      rgba(90, 54, 22, 0.07) 14px
    ),
    linear-gradient(180deg, var(--oak-plank-front) 0%, var(--oak-plank-front-bottom) 100%);
  border-top: 1px solid rgba(255, 243, 218, 0.45);
  box-shadow: 0 6px 14px rgba(58, 33, 12, 0.32);
}

/* Subtle warm label strip directly beneath each shelf plank */
.shelf-labels {
  display: grid;
  gap: 1.6rem;
  padding: 0.75rem 1.75rem 1rem;
  background: linear-gradient(180deg, #b58958 0%, #be9464 100%);
  border-bottom: 1px solid rgba(74, 44, 18, 0.22);
}

.shelf-bay.last-bay .shelf-labels {
  border-bottom: none;
}

.shelf-show-more-wrap {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  z-index: 5;
  display: flex;
  align-items: flex-end;
  justify-content: center;
  height: 96px;
  padding: 0 1rem 0.65rem;
  pointer-events: none;
  background: linear-gradient(
    180deg,
    rgba(42, 24, 10, 0) 0%,
    rgba(42, 24, 10, 0.08) 25%,
    rgba(42, 24, 10, 0.28) 54%,
    rgba(42, 24, 10, 0.56) 80%,
    rgba(42, 24, 10, 0.78) 100%
  );
}

.shelf-show-more-btn {
  pointer-events: auto;
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  padding: 0.4rem 1.1rem;
  border: none;
  background: transparent;
  color: rgba(255, 246, 232, 0.86);
  font-size: 0.9rem;
  font-weight: 600;
  letter-spacing: 0.02em;
  text-shadow: 0 1px 6px rgba(32, 18, 6, 0.55);
  transition: color 0.16s ease, transform 0.16s ease;
}

.show-more-chevron {
  width: 15px;
  height: 15px;
  opacity: 0.85;
  transition: transform 0.16s ease, opacity 0.16s ease;
}

.shelf-show-more-btn:hover {
  color: #fffaf3;
}

.shelf-show-more-btn:hover .show-more-chevron {
  opacity: 1;
  transform: translateY(2px);
}

.shelf-label {
  display: block;
  min-width: 0;
  padding: 0.5rem 0.65rem;
  border-radius: 8px;
  background: rgba(252, 246, 236, 0.88);
  border: 1px solid rgba(110, 72, 36, 0.16);
  box-shadow: 0 2px 6px rgba(64, 38, 15, 0.14);
  contain: layout style;
  transition: background 0.15s ease, transform 0.15s ease;
}

.shelf-label:hover {
  background: #fffcf7;
  transform: translateY(-1px);
}

.label-title {
  font-size: 0.86rem;
  font-weight: 700;
  color: var(--text-primary);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.label-artist {
  margin-top: 0.1rem;
  font-size: 0.76rem;
  color: var(--text-secondary);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.label-rating {
  margin-top: 0.25rem;
  font-size: 0.74rem;
}

.label-score {
  color: var(--accent);
}

.label-score strong {
  font-weight: 700;
}

.label-progress {
  color: var(--text-muted);
  margin-left: 0.2rem;
}

.label-unranked {
  color: var(--text-muted);
  font-style: italic;
}

.label-queue {
  color: #3b5f73;
  font-weight: 600;
}

@media (max-width: 640px) {
  .bookcase {
    border-width: 7px;
  }

  .bay-interior {
    padding: 1.2rem 0.9rem 0;
  }

  .shelf-cds,
  .shelf-labels {
    gap: 0.85rem;
  }

  .shelf-labels {
    padding: 0.65rem 0.9rem 0.85rem;
  }
}
</style>
