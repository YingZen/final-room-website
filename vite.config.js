import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { createSyncMiddleware } from './syncRelay.js'

function syncRelayPlugin() {
  const middleware = createSyncMiddleware()
  return {
    name: 'tlc-sync-relay',
    configureServer(server) {
      server.middlewares.use(middleware)
    },
    configurePreviewServer(server) {
      server.middlewares.use(middleware)
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), syncRelayPlugin()],
})
