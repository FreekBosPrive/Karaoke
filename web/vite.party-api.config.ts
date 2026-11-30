import { defineConfig } from 'vite'

export default defineConfig({
  build: {
    outDir: 'api/generated',
    emptyOutDir: true,
    lib: {
      entry: 'src/state/server.ts',
      formats: ['cjs'],
      fileName: () => 'party.cjs',
    },
    copyPublicDir: false,
  },
})
