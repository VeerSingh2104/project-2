import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vite'

// API_PROXY points a second dev client at another API, e.g. a QA server on
// another port, without touching the usual one.
const api = process.env.API_PROXY || 'http://localhost:4000'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    // In development the browser calls /api on the Vite origin and Vite forwards
    // it to the Express server, so there is no CORS to deal with locally.
    proxy: {
      '/api': api,
      // Realtime notifications (Socket.IO), including the WebSocket upgrade.
      '/socket.io': { target: api, ws: true },
    },
  },
})
