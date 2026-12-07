import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

const isStaticSite = process.env.VITE_STATIC_SITE === 'true'

export default defineConfig({
  base: isStaticSite ? './' : '/',
  plugins: [vue()],
  build: {
    outDir: isStaticSite ? 'static-site' : 'dist',
    emptyOutDir: true,
  },
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://localhost:3001',
        changeOrigin: true,
      },
    },
  },
})
