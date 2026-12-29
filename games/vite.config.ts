import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'
import { english } from './tools/english.ts'

export default defineConfig(({ mode, command }) => {
  // Both languages use the same rooms.
  if (mode === 'english' && command === 'build') Object.assign(process.env, loadEnv('production', import.meta.dirname))
  return {
    base: './',
    plugins: [mode === 'english' && english(), react()],
    build: { chunkSizeWarningLimit: 900 },
  }
})
