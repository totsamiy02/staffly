import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  root: 'src/mobile',
  publicDir: false,
  plugins: [react()],
  // WebView 133 lacks newer typed-array methods used by the default PDF.js build.
  resolve: {
    alias: [
      { find: /^pdfjs-dist$/, replacement: 'pdfjs-dist/legacy/build/pdf.mjs' },
      { find: /^pdfjs-dist\/build\/pdf\.worker\.min\.mjs/, replacement: 'pdfjs-dist/legacy/build/pdf.worker.min.mjs' },
    ],
  },
  build: {
    outDir: '../../dist-android',
    emptyOutDir: true,
    target: 'chrome89',
  },
})
