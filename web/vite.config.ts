import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { env } from 'node:process'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: env.KARAOKE_DEV_CATALOG_ORIGIN ? {
    proxy: { '/api/catalog': { target: env.KARAOKE_DEV_CATALOG_ORIGIN, changeOrigin: true } },
  } : undefined,
})
