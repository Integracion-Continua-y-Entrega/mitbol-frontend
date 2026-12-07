import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'
import { demoProfile } from './dev/demoProfile.ts'

export default defineConfig(({ command, mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_')
  const backendUrl = env.VITE_API_BASE_URL?.trim()
    || env.VITE_API_URL?.trim()
    || 'https://mitbol-backend.onrender.com'

  return {
    plugins: [react(), command === 'serve' && env.VITE_DEMO_PROFILE === 'true' && demoProfile()],
    server: {
      host: '0.0.0.0',
      port: 5173,
      strictPort: true,
      proxy: {
        '/backend': {
          target: backendUrl,
          changeOrigin: true,
          rewrite: (path) => path.replace(/^\/backend(?=\/|$)/, ''),
          proxyTimeout: 90_000,
        },
      },
    },
  }
})
