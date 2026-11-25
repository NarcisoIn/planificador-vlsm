/*
 * API simulada para desarrollar sin backend.
 * Se activa con `npm run dev:mock` / `npm run preview:mock` (modo "mock", ver .env.mock)
 * o con VITE_MOCK_API=1. Responde con contracts/fixtures/*.response.json según la
 * baseNetwork de la solicitud, usando el mismo sobre que la API real:
 *   éxito -> 200 {ok: true, ...}; error de dominio -> 422 {ok: false, error}.
 * Sin fixture para la red base -> 502 INTERNAL_ERROR (sirve para probar el error del servidor).
 */
import { readFileSync, readdirSync } from 'node:fs'
import type { IncomingMessage, ServerResponse } from 'node:http'
import path from 'node:path'
import type { Connect, Plugin } from 'vite'

interface Fixture {
  baseNetwork: string
  response: { ok: boolean }
}

const MAX_BODY = 64 * 1024
const DELAY_MS = 400

function loadFixtures(dir: string): Fixture[] {
  return readdirSync(dir)
    .filter((file) => file.endsWith('.request.json'))
    .map((file) => {
      const request = JSON.parse(readFileSync(path.join(dir, file), 'utf8')) as { baseNetwork: string }
      const responseFile = file.replace('.request.json', '.response.json')
      const response = JSON.parse(readFileSync(path.join(dir, responseFile), 'utf8')) as { ok: boolean }
      return { baseNetwork: request.baseNetwork, response }
    })
}

function send(res: ServerResponse, status: number, body: unknown): void {
  res.statusCode = status
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  res.end(JSON.stringify(body))
}

function failure(code: string, message: string, field?: string) {
  return { ok: false, error: field ? { code, message, field } : { code, message } }
}

function readBody(req: IncomingMessage): Promise<string | null> {
  return new Promise((resolve, reject) => {
    let size = 0
    const chunks: Buffer[] = []
    req.on('data', (chunk: Buffer) => {
      size += chunk.length
      if (size <= MAX_BODY) chunks.push(chunk)
    })
    req.on('end', () => resolve(size > MAX_BODY ? null : Buffer.concat(chunks).toString('utf8')))
    req.on('error', reject)
  })
}

function createHandler(fixturesDir: string): Connect.NextHandleFunction {
  return (req, res, next) => {
    const url = req.url?.split('?')[0]
    if (url === '/api/health' && req.method === 'GET') {
      send(res, 200, { status: 'ok', engineVersion: '0.1.0' })
      return
    }
    if (url !== '/api/plan') {
      next()
      return
    }
    if (req.method !== 'POST') {
      send(res, 405, failure('INVALID_INPUT', 'Método no permitido: usa POST'))
      return
    }
    void (async () => {
      const text = await readBody(req)
      await new Promise((resolve) => setTimeout(resolve, DELAY_MS))
      if (text === null) {
        send(res, 400, failure('INVALID_INPUT', 'El cuerpo de la solicitud supera 64 KB'))
        return
      }
      let body: unknown
      try {
        body = JSON.parse(text)
      } catch {
        send(res, 400, failure('INVALID_INPUT', 'El cuerpo de la solicitud no es JSON válido'))
        return
      }
      const base =
        typeof body === 'object' && body !== null && 'baseNetwork' in body
          ? String((body as { baseNetwork: unknown }).baseNetwork)
          : ''
      // Se releen en cada solicitud para reflejar cambios en los fixtures sin reiniciar.
      const fixture = loadFixtures(fixturesDir).find((f) => f.baseNetwork === base)
      if (!fixture) {
        send(
          res,
          502,
          failure('INTERNAL_ERROR', `API simulada: no hay fixture para la red base "${base}"`),
        )
        return
      }
      send(res, fixture.response.ok ? 200 : 422, fixture.response)
    })().catch(() => send(res, 502, failure('INTERNAL_ERROR', 'API simulada: error interno')))
  }
}

export function mockApi(fixturesDir: string): Plugin {
  return {
    name: 'planificador-mock-api',
    configureServer(server) {
      server.middlewares.use(createHandler(fixturesDir))
    },
    configurePreviewServer(server) {
      server.middlewares.use(createHandler(fixturesDir))
    },
  }
}
