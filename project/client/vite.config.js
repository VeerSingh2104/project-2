import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    // In development the browser calls /api on the Vite origin and Vite forwards
    // it to the Express server, so there is no CORS to deal with locally.
    proxy: {
      '/api': 'http://localhost:4000',
    },
  },
})
