import { fileURLToPath } from 'node:url'
import { createHash } from 'node:crypto'
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'

/** Writes the list of built files and a version made from their contents into the service worker. */
const offline = (): Plugin => {
  let out = ''
  return {
    name: 'lowcam-offline', apply: 'build',
    configResolved(c) { out = join(c.root, c.build.outDir) },
    closeBundle() {
      const files = readdirSync(out, { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).map((f) => relative(out, join(f.parentPath, f.name)).replaceAll('\\', '/')).filter((f) => f !== 'sw.js' && !f.endsWith('.map')).sort()
      const hash = createHash('sha256')
      for (const f of files) hash.update(f).update(readFileSync(join(out, f)))
      const sw = join(out, 'sw.js')
      writeFileSync(sw, readFileSync(sw, 'utf8').replace("'__VERSION__'", JSON.stringify(hash.digest('hex').slice(0, 12))).replace('[/* __FILES__ */]', JSON.stringify(files.map((f) => (f === 'index.html' ? './' : f)))))
    },
  }
}
const host = process.env.LOWCAM_HOST ?? 'http://localhost:2567'
export default defineConfig({
  root: fileURLToPath(new URL('.', import.meta.url)),
  // Relative URLs, so the build also works from a sub-path.
  base: './',
  plugins: [react(), offline()],
  resolve: { alias: { '@lowcam/shared': fileURLToPath(new URL('../../packages/shared/src/index.ts', import.meta.url)) } },
  server: { port: 5173, proxy: { '/api': host, '/matchmake': host } },
  // Previews the page the way a plain web host serves it
  preview: { proxy: {} },
  build: { target: 'es2022', chunkSizeWarningLimit: 2600 },
})
