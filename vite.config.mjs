import { defineConfig } from 'vite'
import { viteSingleFile } from 'vite-plugin-singlefile'
import manifest from './package.json' with { type: 'json' }

export default defineConfig(({ mode }) => ({
  base: './',
  define: { __DEBUG_TOOLS__: mode !== 'release', __APP_VERSION__: JSON.stringify(manifest.version) },
  plugins: mode === 'offline' ? [viteSingleFile()] : [],
  build: {
    outDir: mode === 'offline' ? 'play' : mode === 'release' ? 'dist-release' : 'dist',
    chunkSizeWarningLimit: mode === 'offline' ? 2400 : 1500,
  },
}))
