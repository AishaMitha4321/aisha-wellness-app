import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// Netlify serves the app from the domain root, so the default base ('/') is right.
export default defineConfig({
  plugins: [react()],
})
