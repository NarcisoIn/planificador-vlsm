/// <reference types="vitest/config" />
import path from 'node:path'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'
import { mockApi } from './mock/mockApi.ts'

const root = import.meta.dirname
const repoRoot = path.resolve(root, '..')

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, root, 'VITE_')
  const useMock = env.VITE_MOCK_API === '1' || process.env.VITE_MOCK_API === '1'
  // En modo normal /api se reenvía a la API FastAPI; con la API simulada no hay proxy.
  const proxy = useMock
    ? undefined
    : { '/api': { target: 'http://localhost:8000', changeOrigin: true } }

  return {
    plugins: [
      react(),
      tailwindcss(),
      ...(useMock ? [mockApi(path.join(repoRoot, 'contracts', 'fixtures'))] : []),
    ],
    resolve: { alias: { '@': path.resolve(root, './src') } },
    // Permite importar ../examples/*.json en tiempo de build y en desarrollo.
    server: { fs: { allow: [root, path.join(repoRoot, 'examples')] }, proxy },
    preview: { proxy },
    // La app es una sola vista; react-dom, radix y zod suman ~520 kB sin comprimir (~170 kB gzip).
    build: { chunkSizeWarningLimit: 700 },
    test: {
      include: ['tests/**/*.test.ts'],
      environment: 'node',
    },
  }
})
