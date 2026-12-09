<script setup>
import { RouterView } from 'vue-router'
import CdOpenOverlay from './components/CdOpenOverlay.vue'
</script>

<template>
  <div class="app-shell">
    <RouterView />
    <CdOpenOverlay />
  </div>
</template>

<style scoped>
.app-shell {
  min-height: 100vh;
}
</style>
