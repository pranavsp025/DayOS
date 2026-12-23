import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// Ports come from the repo-root .env (BE_PORT / FE_PORT); shell env vars override.
export default defineConfig(({ mode }) => {
  const env = { ...loadEnv(mode, '..', ''), ...process.env }
  const be = env.BE_PORT || '8000'
  return {
    plugins: [react(), tailwindcss()],
    define: { 'import.meta.env.VITE_BE_PORT': JSON.stringify(be) },
    server: {
      port: Number(env.FE_PORT || 5173),
      proxy: { '/api': { target: `http://localhost:${be}`, rewrite: (p) => p.replace(/^\/api/, '') } },
    },
  }
})
