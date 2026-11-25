/*
 * Exportación CSV con protección contra inyección de fórmulas (CSV injection).
 * Una celda que empieza con =, +, - o @ (o con tabulador / retorno de carro)
 * se antepone con un apóstrofo para que la hoja de cálculo la trate como texto.
 */
import type { PlanSuccess } from './types'

const FORMULA_START = /^[=+\-@\t\r]/

/** Neutraliza fórmulas y aplica el escape estándar de CSV (RFC 4180). */
export function escapeCsvCell(value: string | number): string {
  let text = String(value)
  if (FORMULA_START.test(text)) text = `'${text}`
  if (/[",\r\n]/.test(text) || text !== text.trim()) {
    text = `"${text.replace(/"/g, '""')}"`
  }
  return text
}

export function toCsvRow(cells: ReadonlyArray<string | number>): string {
  return cells.map(escapeCsvCell).join(',')
}

export const CSV_HEADERS = [
  'Nombre',
  'Hosts solicitados',
  'Hosts planeados',
  'CIDR',
  'Prefijo',
  'Máscara',
  'Wildcard',
  'Red',
  'Primer host',
  'Último host',
  'Broadcast',
  'Direcciones utilizables',
  'Direcciones sobrantes',
] as const

/** CSV del plan: una fila por subred, en orden de asignación. Fin de línea CRLF. */
export function planToCsv(plan: PlanSuccess): string {
  const rows = plan.subnets.map((s) =>
    toCsvRow([
      s.name,
      s.requestedHosts,
      s.plannedHosts,
      s.cidr,
      s.prefix,
      s.mask,
      s.wildcard,
      s.network,
      s.firstHost,
      s.lastHost,
      s.broadcast,
      s.usableAddresses,
      s.spareAddresses,
    ]),
  )
  return [toCsvRow(CSV_HEADERS), ...rows].join('\r\n') + '\r\n'
}
