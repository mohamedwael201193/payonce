import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { execSync } from 'node:child_process'
import { writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const rootDir = dirname(fileURLToPath(import.meta.url))

// Dev only: /api is proxied to the dev stub server (scripts/dev-api-stub.mjs,
// port 7401) when it is running. Production serves /api from the real backend
// on the same origin. The stub serves REAL recorded testnet data, labelled
// "Recorded run, 24 Nov 2026" — it is never part of the production build.

function buildStamp() {
  const sha = (process.env.VERCEL_GIT_COMMIT_SHA
    || process.env.RENDER_GIT_COMMIT
    || (() => { try { return execSync('git rev-parse HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim() } catch { return '' } })()
    || 'unknown').trim()
  const short = sha === 'unknown' ? 'unknown' : sha.slice(0, 7)
  const line = `build: ${short} ${sha}\n`
  return {
    name: 'build-stamp',
    buildStart() {
      writeFileSync(resolve(rootDir, 'public/build-stamp.txt'), line)
    },
    closeBundle() {
      try { writeFileSync(resolve(rootDir, 'dist/build-stamp.txt'), line) } catch { /* preview / missing dist */ }
    },
  }
}

export default defineConfig({
  plugins: [react(), tailwindcss(), buildStamp()],
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:7401',
        changeOrigin: true,
      },
    },
  },
  preview: {
    port: 4173,
  },
  build: {
    rollupOptions: {
      output: {
        // Long-lived vendor chunks: they change only when a dependency changes, so a
        // redeploy of our own code does not make returning visitors fetch React again.
        manualChunks(id) {
          if (!id.includes('node_modules')) return undefined
          if (/[\\/]node_modules[\\/](react|react-dom|scheduler|react-router|react-router-dom|@remix-run)[\\/]/.test(id)) return 'vendor-react'
          if (id.includes('@tanstack')) return 'vendor-query'
          if (/framer-motion|motion-dom|motion-utils/.test(id)) return 'vendor-motion'
          if (id.includes('lucide-react')) return 'vendor-icons'
          return undefined
        },
      },
    },
  },
})
