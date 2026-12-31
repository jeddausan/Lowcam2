import { existsSync } from 'node:fs'
import { defineConfig, devices } from '@playwright/test'

const port = 2577
// Use a preinstalled Chromium when there is one; otherwise run `npx playwright install chromium` once.
const executablePath = ['/opt/pw-browsers/chromium', '/opt/pw-browsers/chromium/chrome-linux/chrome'].find((p) => existsSync(p) && !p.endsWith('browsers/chromium'))
const gl = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']
export default defineConfig({
  testDir: 'tests/e2e', timeout: 110_000, workers: 2, fullyParallel: true, reporter: [['list']], outputDir: 'node_modules/.cache/playwright',
  use: { baseURL: `http://localhost:${port}`, launchOptions: { args: gl, executablePath }, actionTimeout: 20_000 },
  projects: [
    { name: 'desktop', testIgnore: /mobile/, use: { viewport: { width: 800, height: 450 } } },
    { name: 'mobile', testMatch: /mobile/, use: { ...devices['Pixel 7 landscape'], deviceScaleFactor: 1 } },
  ],
  webServer: { command: 'npm start', url: `http://localhost:${port}/api/host`, env: { PORT: String(port), LAN_ADDRESS: '192.168.7.7' }, reuseExistingServer: false, timeout: 20_000 },
})
