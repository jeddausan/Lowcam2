import { fileURLToPath } from 'node:url'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

const host = process.env.LOWCAM_HOST ?? 'http://localhost:2567'
export default defineConfig({
  root: fileURLToPath(new URL('.', import.meta.url)),
  // Relative URLs, so the build also works from a sub-path.
  base: './',
  plugins: [react()],
  resolve: { alias: { '@lowcam/shared': fileURLToPath(new URL('../../packages/shared/src/index.ts', import.meta.url)) } },
  server: { port: 5173, proxy: { '/api': host, '/matchmake': host } },
  build: { target: 'es2022', chunkSizeWarningLimit: 2600 },
})
