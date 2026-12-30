import { defineConfig, loadEnv, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'

// The login also works on localhost: api/login.js runs inside the dev server, with PORTAL_PASSWORD from .env.local
const localLogin = (password: string): Plugin => ({
  name: 'local-login',
  apply: 'serve',
  configureServer(server) {
    server.middlewares.use('/api/login', async (req: any, res: any) => {
      const g = globalThis as any
      g.process.env.PORTAL_PASSWORD = password
      const parts: string[] = []
      for await (const part of req) parts.push(String(part))
      try { req.body = JSON.parse(parts.join('')) } catch { req.body = undefined }
      res.status = (code: number) => { res.statusCode = code; return res }
      res.json = (data: unknown) => { res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(data)) }
      const { default: handler } = await server.ssrLoadModule('/api/login.js')
      await handler(req, res)
    })
  },
})

// https://vite.dev/config/
export default defineConfig(({ mode }) => ({
  plugins: [react(), localLogin(loadEnv(mode, '.', 'PORTAL_').PORTAL_PASSWORD || '')],
}))
