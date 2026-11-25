/*
 * Cliente de la API. Llama a POST /api/plan (en desarrollo, el proxy de Vite
 * lo reenvía a http://localhost:8000, o lo atiende la API simulada).
 *
 * La API devuelve el mismo sobre que el motor (contracts/README.md):
 *   200 -> {ok: true, ...}
 *   422 (dominio), 400 (entrada malformada) y 502 (motor caído) -> {ok: false, error: {code, message, field?}}
 * El cliente lee `body.error`.
 */
import { planFailureSchema, planSuccessSchema, type PlanRequest } from './schema'
import type { PlanError, PlanSuccess } from './types'

export type PlanResult =
  | { kind: 'success'; plan: PlanSuccess }
  /** Error de dominio o de entrada: el mensaje se muestra tal cual y `field` marca el control. */
  | { kind: 'domain-error'; error: PlanError }
  /** Falla del servidor, del motor o de la red. */
  | { kind: 'server-error'; error: PlanError; status: number | null }

const GENERIC_SERVER_MESSAGE =
  'El servidor no pudo calcular el plan. Intenta de nuevo en unos segundos.'

function parseErrorBody(body: unknown): PlanError | null {
  const parsed = planFailureSchema.safeParse(body)
  return parsed.success ? parsed.data.error : null
}

export function interpretResponse(status: number, body: unknown): PlanResult {
  if (status === 200) {
    const parsed = planSuccessSchema.safeParse(body)
    if (parsed.success) return { kind: 'success', plan: parsed.data }
    return {
      kind: 'server-error',
      status,
      error: { code: 'INTERNAL_ERROR', message: 'La respuesta del servidor no tiene el formato esperado.' },
    }
  }
  const error = parseErrorBody(body)
  if ((status === 422 || status === 400) && error) {
    return { kind: 'domain-error', error }
  }
  return {
    kind: 'server-error',
    status,
    error: error ?? { code: 'INTERNAL_ERROR', message: GENERIC_SERVER_MESSAGE },
  }
}

export async function requestPlan(request: PlanRequest, signal?: AbortSignal): Promise<PlanResult> {
  let response: Response
  try {
    response = await fetch('/api/plan', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(request),
      signal,
    })
  } catch (cause) {
    if (cause instanceof DOMException && cause.name === 'AbortError') throw cause
    return {
      kind: 'server-error',
      status: null,
      error: {
        code: 'INTERNAL_ERROR',
        message: 'No se pudo conectar con la API. Verifica que el servidor esté en ejecución.',
      },
    }
  }
  let body: unknown = null
  try {
    body = await response.json()
  } catch {
    body = null
  }
  return interpretResponse(response.status, body)
}

export interface HealthStatus {
  status: 'ok' | 'unavailable'
  engineVersion: string | null
}

/** GET /api/health: 200 {status: "ok", engineVersion} o 503 {status: "unavailable", engineVersion: null}. */
export async function fetchHealth(signal?: AbortSignal): Promise<HealthStatus> {
  try {
    const response = await fetch('/api/health', { signal, headers: { Accept: 'application/json' } })
    const body = (await response.json()) as Partial<HealthStatus>
    if (response.ok && body.status === 'ok' && typeof body.engineVersion === 'string') {
      return { status: 'ok', engineVersion: body.engineVersion }
    }
  } catch (cause) {
    if (cause instanceof DOMException && cause.name === 'AbortError') throw cause
  }
  return { status: 'unavailable', engineVersion: null }
}
