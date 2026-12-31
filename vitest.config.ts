import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'
export default defineConfig({
  resolve: { alias: { '@lowcam/shared': fileURLToPath(new URL('./packages/shared/src/index.ts', import.meta.url)) } },
  test: { include: ['tests/{unit,integration,multiplayer}/**/*.test.ts'], testTimeout: 60000, hookTimeout: 60000 },
})
