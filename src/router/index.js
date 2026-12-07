import { createRouter, createWebHashHistory, createWebHistory } from 'vue-router'
import ShelfView from '../views/ShelfView.vue'
import AlbumDetailView from '../views/AlbumDetailView.vue'
import { IS_STATIC_SITE } from '../api/client.js'

export const router = createRouter({
  history: IS_STATIC_SITE ? createWebHashHistory() : createWebHistory(),
  routes: [
    { path: '/', name: 'shelf', component: ShelfView },
    { path: '/album/:id', name: 'album', component: AlbumDetailView, props: true },
  ],
  scrollBehavior() {
    return { top: 0 }
  },
})
