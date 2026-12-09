<script setup>
import { computed } from 'vue'
import { cdOpenState, skipCdOpen } from '../utils/cdOpenTransition.js'

const stageStyle = computed(() => {
  const r = cdOpenState.originRect
  if (!r) return {}
  return {
    left: `${r.left}px`,
    top: `${r.top}px`,
    width: `${r.width}px`,
    height: `${r.height}px`,
  }
})
</script>

<template>
  <Teleport to="body">
    <div
      v-if="cdOpenState.active && cdOpenState.album && cdOpenState.originRect"
      class="cd-open-layer"
      :class="`phase-${cdOpenState.phase}`"
      @click="skipCdOpen"
    >
      <div class="cd-stage" :style="stageStyle">
        <div
          class="cd-case-3d"
          :class="{ isOpen: cdOpenState.phase === 'open' || cdOpenState.phase === 'fade' }"
        >
          <!-- Stationary Back Tray with CD Disc Inside -->
          <div class="case-tray">
            <div class="tray-rib-left" aria-hidden="true"></div>
            <div class="tray-well">
              <div class="cd-disc" :class="{ spinning: cdOpenState.phase === 'open' || cdOpenState.phase === 'fade' }">
                <div class="cd-art-ring" aria-hidden="true">
                  <img
                    v-if="cdOpenState.album.coverUrl"
                    :src="cdOpenState.album.coverUrl"
                    alt=""
                    class="cd-label-art"
                    decoding="async"
                  />
                </div>
                <div class="cd-rainbow" aria-hidden="true"></div>
                <div class="cd-sheen-sweep" aria-hidden="true"></div>
                <div class="cd-clamp-ring" aria-hidden="true"></div>
                <div class="cd-center-hole" aria-hidden="true">
                  <div class="spindle-hub"></div>
                </div>
              </div>
            </div>
            <div class="tray-rib-right" aria-hidden="true"></div>
          </div>

          <!-- Hinged Front Lid (swings open to the left) -->
          <div class="case-lid">
            <!-- Front Face: exact jewel case cover -->
            <div class="lid-front">
              <div class="lid-spine" aria-hidden="true"></div>
              <div class="lid-cover-wrap">
                <img
                  v-if="cdOpenState.album.coverUrl"
                  :src="cdOpenState.album.coverUrl"
                  :alt="`${cdOpenState.album.title} cover`"
                  class="lid-cover"
                />
                <div v-else class="lid-placeholder">◎</div>
                <div class="lid-sheen" aria-hidden="true"></div>
              </div>
            </div>

            <!-- Inside Face: booklet liner notes -->
            <div class="lid-inside">
              <div class="booklet-clip clip-top" aria-hidden="true"></div>
              <div class="booklet-clip clip-bottom" aria-hidden="true"></div>
              <div class="inside-bg" aria-hidden="true">
                <img
                  v-if="cdOpenState.album.coverUrl"
                  :src="cdOpenState.album.coverUrl"
                  alt=""
                  class="inside-blur-img"
                />
              </div>
              <div class="inside-content">
                <span class="inside-artist">{{ cdOpenState.album.artist }}</span>
                <strong class="inside-title">{{ cdOpenState.album.title }}</strong>
                <span v-if="cdOpenState.album.releaseYear" class="inside-year">
                  {{ cdOpenState.album.releaseYear }}
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<style scoped>
.cd-open-layer {
  position: fixed;
  inset: 0;
  z-index: 9999;
  background: transparent;
  cursor: pointer;
  transition: opacity 0.2s ease;
}

.cd-open-layer.phase-fade {
  opacity: 0;
}

.cd-stage {
  position: fixed;
  perspective: 1100px;
  perspective-origin: 50% 50%;
}

.cd-case-3d {
  position: relative;
  width: 100%;
  height: 100%;
  transform-style: preserve-3d;
  will-change: transform;
  transition: transform 0.42s cubic-bezier(0.22, 1, 0.36, 1);
}

.cd-case-3d.isOpen {
  transform: scale(1.04);
}

/* Stationary CD Tray (right half when open) */
.case-tray {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  border-radius: 3px 5px 5px 3px;
  background: linear-gradient(145deg, #25201c 0%, #151210 100%);
  border: 1px solid rgba(255, 255, 255, 0.32);
  box-shadow:
    0 24px 50px rgba(18, 10, 4, 0.65),
    0 8px 18px rgba(18, 10, 4, 0.45),
    inset 0 1px 0 rgba(255, 255, 255, 0.2);
  overflow: hidden;
  transform: translateZ(-2px);
}

.tray-rib-left {
  width: 9%;
  min-width: 14px;
  height: 100%;
  background: repeating-linear-gradient(
    to bottom,
    rgba(255, 255, 255, 0.14) 0px,
    rgba(255, 255, 255, 0.14) 1px,
    rgba(10, 8, 6, 0.7) 1px,
    rgba(10, 8, 6, 0.7) 3px
  );
  border-right: 1px solid rgba(255, 255, 255, 0.12);
  flex-shrink: 0;
}

.tray-rib-right {
  width: 8px;
  height: 100%;
  background: linear-gradient(90deg, transparent, rgba(255, 255, 255, 0.06));
  flex-shrink: 0;
}

.tray-well {
  flex: 1;
  height: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 6%;
  position: relative;
}

.tray-well::before {
  content: '';
  position: absolute;
  width: 90%;
  aspect-ratio: 1 / 1;
  border-radius: 50%;
  background: radial-gradient(circle, #0e0c0a 60%, #1d1916 100%);
  box-shadow:
    inset 0 3px 10px rgba(0, 0, 0, 0.85),
    0 1px 0 rgba(255, 255, 255, 0.08);
}

/* The CD Disc */
.cd-disc {
  position: relative;
  width: 87%;
  aspect-ratio: 1 / 1;
  border-radius: 50%;
  overflow: hidden;
  background: #d8d4ce;
  box-shadow:
    0 3px 10px rgba(0, 0, 0, 0.55),
    inset 0 0 0 1px rgba(255, 255, 255, 0.55);
  display: flex;
  align-items: center;
  justify-content: center;
  transform: rotate(-18deg);
  will-change: transform;
  transition: transform 0.7s cubic-bezier(0.22, 1, 0.36, 1);
}

.cd-disc.spinning {
  transform: rotate(38deg);
}

/* Subtle printed album-art disc face layered beneath translucent metallic sheen */
.cd-art-ring {
  position: absolute;
  inset: 0;
  border-radius: 50%;
  overflow: hidden;
  opacity: 0.48;
}

.cd-label-art {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

/* Iridescent holographic CD reflections */
.cd-rainbow {
  position: absolute;
  inset: 0;
  border-radius: 50%;
  opacity: 0.74;
  background:
    conic-gradient(
      from 25deg,
      rgba(255, 255, 255, 0.92) 0deg,
      rgba(218, 224, 235, 0.85) 35deg,
      rgba(165, 226, 255, 0.75) 62deg,
      rgba(255, 210, 238, 0.75) 88deg,
      rgba(255, 244, 184, 0.78) 115deg,
      rgba(212, 218, 224, 0.88) 150deg,
      rgba(255, 255, 255, 0.94) 185deg,
      rgba(182, 236, 226, 0.76) 225deg,
      rgba(206, 194, 255, 0.76) 258deg,
      rgba(255, 224, 186, 0.78) 295deg,
      rgba(220, 222, 228, 0.88) 330deg,
      rgba(255, 255, 255, 0.92) 360deg
    );
}

/* Subtle diagonal specular glint */
.cd-sheen-sweep {
  position: absolute;
  inset: 0;
  border-radius: 50%;
  background: linear-gradient(
    130deg,
    rgba(255, 255, 255, 0.5) 0%,
    rgba(255, 255, 255, 0.08) 38%,
    transparent 44%,
    rgba(255, 255, 255, 0.16) 72%,
    transparent 85%
  );
  pointer-events: none;
}

/* Translucent polycarbonate inner ring */
.cd-clamp-ring {
  position: relative;
  z-index: 2;
  width: 34%;
  height: 34%;
  border-radius: 50%;
  background: radial-gradient(
    circle,
    transparent 46%,
    rgba(255, 255, 255, 0.45) 48%,
    rgba(195, 190, 182, 0.55) 75%,
    rgba(255, 255, 255, 0.65) 95%,
    rgba(90, 80, 70, 0.35) 100%
  );
  box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.45);
}

/* Center spindle hole + molded rosette teeth */
.cd-center-hole {
  position: absolute;
  z-index: 3;
  width: 17%;
  height: 17%;
  border-radius: 50%;
  background: #171412;
  box-shadow:
    inset 0 2px 4px rgba(0, 0, 0, 0.9),
    0 0 0 2px rgba(255, 255, 255, 0.35);
  display: flex;
  align-items: center;
  justify-content: center;
}

.spindle-hub {
  width: 72%;
  height: 72%;
  border-radius: 50%;
  background: repeating-conic-gradient(
    from 0deg,
    #352f2a 0deg 20deg,
    #14110f 20deg 45deg
  );
  box-shadow: inset 0 1px 2px rgba(255, 255, 255, 0.25);
}

/* Hinged Front Lid */
.case-lid {
  position: absolute;
  inset: 0;
  transform-origin: left center;
  transform-style: preserve-3d;
  transform: rotateY(0deg);
  will-change: transform;
  transition: transform 0.52s cubic-bezier(0.26, 0.9, 0.28, 1);
  z-index: 4;
}

.cd-case-3d.isOpen .case-lid {
  transform: rotateY(-136deg);
}

.lid-front,
.lid-inside {
  position: absolute;
  inset: 0;
  backface-visibility: hidden;
  border-radius: 3px 5px 5px 3px;
  overflow: hidden;
}

.lid-front {
  display: flex;
  background: #231d18;
  border: 1px solid rgba(255, 255, 255, 0.5);
  box-shadow:
    0 18px 36px rgba(18, 10, 4, 0.52),
    0 4px 10px rgba(18, 10, 4, 0.35),
    inset 0 1px 0 rgba(255, 255, 255, 0.55);
}

.lid-spine {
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
  box-shadow: inset -2px 0 4px rgba(0, 0, 0, 0.35);
  flex-shrink: 0;
}

.lid-cover-wrap {
  position: relative;
  flex: 1;
  background: #3a2d22;
}

.lid-cover {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}

.lid-placeholder {
  width: 100%;
  height: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 3rem;
  color: var(--accent);
  background: #e8d8c0;
}

.lid-sheen {
  position: absolute;
  inset: 0;
  background: linear-gradient(
    125deg,
    rgba(255, 255, 255, 0.26) 0%,
    rgba(255, 255, 255, 0.06) 35%,
    transparent 39%
  );
  pointer-events: none;
}

/* Inside of the Front Cover (Booklet Liner Notes) */
.lid-inside {
  transform: rotateY(180deg);
  background: radial-gradient(circle at 50% 40%, #2d2219 0%, #15100c 100%);
  border: 1px solid rgba(255, 255, 255, 0.28);
  box-shadow:
    inset 0 0 20px rgba(0, 0, 0, 0.55),
    -10px 12px 24px rgba(14, 8, 3, 0.45);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 1.5rem 1.25rem;
}

.inside-bg {
  position: absolute;
  inset: 0;
  overflow: hidden;
  opacity: 0.16;
}

.inside-blur-img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  transform: scale(1.06);
}

.inside-content {
  position: relative;
  z-index: 2;
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
  gap: 0.35rem;
  color: #f7efe2;
}

.inside-artist {
  font-size: 0.74rem;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: rgba(247, 239, 226, 0.72);
  font-weight: 600;
}

.inside-title {
  font-family: var(--font-display);
  font-size: 0.9rem;
  line-height: 1.25;
  color: #fffaf2;
  text-shadow: 0 2px 8px rgba(0, 0, 0, 0.55);
}

.inside-year {
  font-size: 0.76rem;
  color: rgba(247, 239, 226, 0.56);
  margin-top: 0.1rem;
}

/* Little clear plastic booklet retainer tabs */
.booklet-clip {
  position: absolute;
  right: 16%;
  width: 24px;
  height: 6px;
  border-radius: 3px;
  background: rgba(255, 255, 255, 0.22);
  border: 1px solid rgba(255, 255, 255, 0.24);
  z-index: 3;
}

.clip-top {
  top: 7px;
}

.clip-bottom {
  bottom: 7px;
}
</style>
