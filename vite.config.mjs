import { execFileSync } from 'node:child_process'
import { defineConfig } from 'vite'
import { viteSingleFile } from 'vite-plugin-singlefile'
import manifest from './package.json' with { type: 'json' }

function buildCommit() {
  if (process.env.GITHUB_SHA) return process.env.GITHUB_SHA
  try { return execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim() }
  catch { return '' }
}

export default defineConfig(({ mode }) => ({
  base: './',
  define: { __DEBUG_TOOLS__: mode !== 'release', __APP_VERSION__: JSON.stringify(manifest.version) },
  plugins: [{
    name: 'labyrinth-build-metadata',
    transformIndexHtml: {
      order: 'pre',
      handler: () => [
        { tag: 'meta', attrs: { name: 'app-version', content: manifest.version }, injectTo: 'head' },
        { tag: 'meta', attrs: { name: 'build-commit', content: buildCommit() }, injectTo: 'head' },
      ],
    },
  }, ...(mode === 'offline' ? [viteSingleFile()] : [])],
  build: {
    outDir: mode === 'offline' ? 'play' : mode === 'release' ? 'dist-release' : 'dist',
    chunkSizeWarningLimit: mode === 'offline' ? 2400 : 1500,
  },
}))
