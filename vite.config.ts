import type { Plugin } from 'vite'
import { defineConfig } from 'vitest/config'
import solid from 'vite-plugin-solid'
import { mkdirSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { assetLoader } from './build/asset-loader.ts'
import pkg from './package.json' with { type: 'json' }

const backend = process.env.OPENLIST_BACKEND ?? 'http://localhost:5299'
const proxied = ['/api', '/d', '/p', '/sd', '/ad', '/ae', '/ap', '/sad']

// The backend expects these directories to exist inside dist/.
function keepDirs(): Plugin {
  return {
    name: 'openlist-keep-dirs',
    apply: 'build',
    closeBundle() {
      for (const d of ['images', 'static', 'streamer']) {
        const dir = fileURLToPath(new URL(`./dist/${d}`, import.meta.url))
        mkdirSync(dir, { recursive: true })
        writeFileSync(`${dir}/.keep`, '')
      }
    },
  }
}

export default defineConfig({
  base: './',
  plugins: [solid(), assetLoader(), keepDirs()],
  build: { target: 'es2022', manifest: true, modulePreload: { polyfill: false } },
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  resolve: { alias: { '~': fileURLToPath(new URL('./src', import.meta.url)) } },
  server: {
    proxy: Object.fromEntries(proxied.map((p) => [`^${p}(/|$)`, { target: backend, changeOrigin: true }])),
  },
  // testTimeout stays well above asyncUtilTimeout (tests/setup.ts) so a failing wait reports its own message and DOM.
  test: { environment: 'jsdom', env: { TZ: 'UTC' }, setupFiles: ['./tests/setup.ts'], testTimeout: 15_000 },
})
