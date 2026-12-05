import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export const baseConfig = { plugins: [react(), tailwindcss()] }

export default defineConfig(({ command, mode, isPreview }) => {
  if (command !== 'serve' || isPreview) return baseConfig

  const { VITE_API_URL } = loadEnv(mode, '.', 'VITE_')
  const backend = new URL(VITE_API_URL || 'http://localhost:8000')
  // Uvicorn local escucha en IPv4. El navegador se queda en el origen de Vite.
  if (backend.hostname === 'localhost') backend.hostname = '127.0.0.1'
  const target = backend.origin

  return {
    ...baseConfig,
    define: { 'import.meta.env.VITE_API_URL': JSON.stringify('') },
    server: {
      proxy: {
        '/api': { target },
        '/uploads': { target },
      },
    },
  }
})
