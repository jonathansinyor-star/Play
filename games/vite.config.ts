import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { english } from './tools/english.ts'

export default defineConfig(({ mode }) => ({
  base: './',
  plugins: [mode === 'english' && english(), react()],
  build: { chunkSizeWarningLimit: 900 },
}))
