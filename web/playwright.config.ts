import { defineConfig, devices } from '@playwright/test'

/**
 * E2E contra la pila real: uvicorn sirve web/dist y llama al binario del motor.
 * Requiere haber compilado el motor (cabal build) y el frontend (npm run build).
 * Con E2E_BASE_URL (por ejemplo http://localhost:8080 del contenedor) no se
 * levanta servidor propio.
 */
const external = process.env.E2E_BASE_URL
const port = 8091

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  retries: 0,
  reporter: [['list']],
  use: {
    baseURL: external ?? `http://127.0.0.1:${port}`,
    colorScheme: 'light',
    locale: 'es-MX',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 1000 } } }],
  webServer: external
    ? undefined
    : {
        command: `ENGINE_BIN="$(cd ../engine && cabal list-bin engine)" STATIC_DIR=../web/dist CORS_ORIGINS= ../api/.venv/bin/uvicorn app.main:app --app-dir ../api --port ${port}`,
        url: `http://127.0.0.1:${port}/api/health`,
        reuseExistingServer: false,
        timeout: 60_000,
      },
})
