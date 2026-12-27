import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  root: 'src/mobile',
  publicDir: false,
  plugins: [react()],
  build: {
    outDir: '../../dist-android',
    emptyOutDir: true,
    target: 'chrome89',
  },
})
