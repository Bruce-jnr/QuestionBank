import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'

const envDir = fileURLToPath(new URL('../', import.meta.url))
const { routePortals } = createRequire(import.meta.url)('../backend/middleware/portals.js')

export default defineConfig(({ mode }) => {
  const { VITE_PORTAL_DOMAIN: value } = loadEnv(mode, envDir)
  const domain = value?.trim().toLowerCase()
  const portals = routePortals(domain, { development: true })

  return {
    envDir,
    plugins: [
      react(),
      {
        name: 'portal-hosts',
        configureServer(server) {
          server.middlewares.use((req, res, next) => {
            if (/^\/(?:@|src\/|node_modules\/)/.test(req.url)) return next()
            return portals(req, res, next)
          })
        },
      },
    ],
    server: {
      port: 5173,
      allowedHosts: domain ? [domain, `www.${domain}`, `admin.${domain}`, `student.${domain}`] : [],
      proxy: {
        '/api': { target: 'http://localhost:3000', changeOrigin: false },
        '/uploads': 'http://localhost:3000',
      },
    },
  }
})
