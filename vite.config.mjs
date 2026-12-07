import { defineConfig } from 'vite'
import { viteSingleFile } from 'vite-plugin-singlefile'

export default defineConfig(({ mode }) => ({
  base: './',
  define: { __DEBUG_TOOLS__: mode !== 'release' },
  plugins: mode === 'offline' ? [viteSingleFile()] : [],
  build: {
    outDir: mode === 'offline' ? 'play' : mode === 'release' ? 'dist-release' : 'dist',
    chunkSizeWarningLimit: mode === 'offline' ? 2400 : 1500,
  },
}))
