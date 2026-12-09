<script setup>
import { computed, ref } from 'vue'
import { RouterLink, useRouter } from 'vue-router'
import { cdOpenState, startCdOpen } from '../utils/cdOpenTransition.js'

const router = useRouter()
const jewelCaseRef = ref(null)

const isOpening = computed(
  () => cdOpenState.active && cdOpenState.album?.id === props.album.id
)

function handleOpen(event) {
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
  startCdOpen(props.album, jewelCaseRef.value, router)
}

const props = defineProps({
  album: {
    type: Object,
    required: true,
  },
  rank: {
    type: Number,
    default: null,
  },
})

const formattedRating = computed(() => {
  if (props.album.averageRating === null || props.album.averageRating === undefined) {
    return null
  }
  return props.album.averageRating.toFixed(2)
})

const ratingTier = computed(() => {
  if (props.album.inQueue) return 'queue'
  const avg = props.album.averageRating
  if (avg === null || avg === undefined) return 'unranked'
  if (avg >= 4.25) return 'gold'
  if (avg >= 3.25) return 'warm'
  return 'muted'
})
</script>

<template>
  <RouterLink v-slot="{ href }" custom :to="`/album/${album.id}`">
    <a :href="href" class="cd-item" @click="handleOpen">
      <div class="jewel-stand" :class="{ 'is-opening': isOpening }">
        <div ref="jewelCaseRef" class="jewel-case" :data-album-id="album.id">
          <div class="jewel-spine" aria-hidden="true"></div>
          <div class="jewel-cover-wrap">
            <img
              v-if="album.coverUrl"
              :src="album.coverUrl"
              :alt="`${album.title} cover`"
              class="jewel-cover"
              loading="lazy"
            />
            <div v-else class="jewel-placeholder">
              <span class="disc-icon">◎</span>
              <span class="placeholder-title">{{ album.title }}</span>
            </div>

            <div class="jewel-sheen" aria-hidden="true"></div>

            <span v-if="rank !== null" class="rank-pill">#{{ rank }}</span>
            <span class="rating-pill" :class="`tier-${ratingTier}`">
              <template v-if="formattedRating">★ {{ formattedRating }}</template>
              <template v-else-if="album.inQueue">In Queue</template>
              <template v-else>Unranked</template>
            </span>
          </div>
        </div>
        <!-- Contact shadow right where the CD case meets the wooden plank -->
        <div class="cd-contact-shadow" aria-hidden="true"></div>
      </div>
    </a>
  </RouterLink>
</template>

<style scoped>
.cd-item {
  display: flex;
  flex-direction: column;
  width: 100%;
  min-width: 0;
  transition: transform 0.22s cubic-bezier(0.22, 1, 0.36, 1);
}

.cd-item:hover {
  transform: translateY(-7px);
}

.jewel-stand {
  position: relative;
  width: 100%;
}

.jewel-stand.is-opening {
  opacity: 0;
}

.jewel-case {
  position: relative;
  z-index: 2;
  display: flex;
  width: 100%;
  aspect-ratio: 1.09 / 1;
  border-radius: 3px 4px 4px 3px;
  overflow: hidden;
  background: #231d18;
  border: 1px solid rgba(255, 255, 255, 0.45);
  box-shadow:
    0 10px 18px rgba(58, 34, 14, 0.42),
    0 3px 5px rgba(42, 24, 9, 0.35),
    inset 0 1px 0 rgba(255, 255, 255, 0.55);
  transition: box-shadow 0.22s ease;
}

.cd-item:hover .jewel-case {
  box-shadow:
    0 18px 28px rgba(58, 34, 14, 0.48),
    0 6px 10px rgba(42, 24, 9, 0.32),
    inset 0 1px 0 rgba(255, 255, 255, 0.65);
}

.cd-contact-shadow {
  position: relative;
  z-index: 1;
  height: 7px;
  margin: -3px 4% 0;
  border-radius: 50%;
  background: radial-gradient(
    ellipse at center,
    rgba(56, 32, 12, 0.58) 0%,
    rgba(56, 32, 12, 0) 72%
  );
  transition: opacity 0.22s ease, transform 0.22s ease;
}

.cd-item:hover .cd-contact-shadow {
  opacity: 0.45;
  transform: scaleX(0.92);
}

/* Classic clear/tinted CD jewel case left hinge */
.jewel-spine {
  width: 9%;
  min-width: 12px;
  background:
    repeating-linear-gradient(
      to bottom,
      rgba(255, 255, 255, 0.28) 0px,
      rgba(255, 255, 255, 0.28) 1px,
      rgba(36, 28, 22, 0.72) 1px,
      rgba(36, 28, 22, 0.72) 3px
    );
  border-right: 1px solid rgba(255, 255, 255, 0.32);
  box-shadow: inset -2px 0 4px rgba(0, 0, 0, 0.35);
  flex-shrink: 0;
}

.jewel-cover-wrap {
  position: relative;
  flex: 1;
  overflow: hidden;
  background: #3a2d22;
}

.jewel-cover {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}

.jewel-placeholder {
  width: 100%;
  height: 100%;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 0.4rem;
  padding: 0.75rem;
  text-align: center;
  background: linear-gradient(135deg, #efe2ce 0%, #d4be9f 100%);
  color: var(--text-secondary);
}

.disc-icon {
  font-size: 2rem;
  color: var(--accent);
}

.placeholder-title {
  font-size: 0.78rem;
  font-weight: 600;
  line-height: 1.2;
}

/* Crisp plastic jewel-case sheen */
.jewel-sheen {
  position: absolute;
  inset: 0;
  background: linear-gradient(
    125deg,
    rgba(255, 255, 255, 0.24) 0%,
    rgba(255, 255, 255, 0.06) 35%,
    transparent 39%,
    transparent 100%
  );
  pointer-events: none;
}

.rank-pill {
  position: absolute;
  top: 7px;
  left: 7px;
  padding: 2px 7px;
  border-radius: 999px;
  font-size: 0.7rem;
  font-weight: 700;
  letter-spacing: 0.02em;
  background: rgba(34, 22, 12, 0.78);
  color: #fff8ee;
  backdrop-filter: blur(6px);
  border: 1px solid rgba(255, 255, 255, 0.25);
}

.rating-pill {
  position: absolute;
  top: 7px;
  right: 7px;
  padding: 2px 8px;
  border-radius: 999px;
  font-size: 0.72rem;
  font-weight: 700;
  backdrop-filter: blur(6px);
  border: 1px solid rgba(255, 255, 255, 0.25);
}

.tier-gold {
  background: rgba(242, 181, 68, 0.96);
  color: #261606;
  border-color: rgba(255, 245, 214, 0.75);
}

.tier-warm {
  background: rgba(36, 24, 14, 0.82);
  color: #f9d48b;
}

.tier-muted {
  background: rgba(36, 24, 14, 0.8);
  color: #e8d9c7;
}

.tier-unranked {
  background: rgba(36, 24, 14, 0.72);
  color: #d7c5b0;
  font-weight: 500;
}

.tier-queue {
  background: rgba(54, 78, 92, 0.88);
  color: #e6f2f8;
  border-color: rgba(210, 234, 246, 0.35);
  font-weight: 600;
}
</style>
