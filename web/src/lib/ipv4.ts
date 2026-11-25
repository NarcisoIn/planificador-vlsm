/*
 * Utilidades IPv4 puras para la interfaz (formato y binario).
 * El cálculo del plan lo hace el motor; aquí solo se presenta lo que devuelve.
 */

/** Octeto estricto: 0-255 sin ceros a la izquierda (igual que el contrato). */
const OCTET = '(25[0-5]|2[0-4][0-9]|1[0-9]{2}|[1-9]?[0-9])'

export const IPV4_PATTERN = new RegExp(`^(${OCTET}\\.){3}${OCTET}$`)
export const CIDR_PATTERN = new RegExp(`^(${OCTET}\\.){3}${OCTET}/(3[0-2]|[12]?[0-9])$`)

/** Convierte una IPv4 estricta en entero sin signo; null si no es válida. */
export function parseIPv4(ip: string): number | null {
  if (!IPV4_PATTERN.test(ip)) return null
  return ip
    .split('.')
    .reduce((acc, octet) => acc * 256 + Number(octet), 0)
}

/** Convierte un entero sin signo de 32 bits en notación punto-decimal. */
export function formatIPv4(value: number): string {
  return [24, 16, 8, 0].map((shift) => Math.floor(value / 2 ** shift) % 256).join('.')
}

export interface ParsedCidr {
  network: number
  prefix: number
  size: number
}

/** Interpreta "a.b.c.d/p"; null si no cumple el patrón estricto. */
export function parseCidr(cidr: string): ParsedCidr | null {
  if (!CIDR_PATTERN.test(cidr)) return null
  const [ip = '', prefixText = ''] = cidr.split('/')
  const network = parseIPv4(ip)
  if (network === null) return null
  const prefix = Number(prefixText)
  return { network, prefix, size: blockSize(prefix) }
}

/** Número de direcciones de un bloque /prefix. */
export function blockSize(prefix: number): number {
  return 2 ** (32 - prefix)
}

/** 32 bits de la dirección, agrupados en octetos separados por punto. */
export function toBinaryOctets(ip: string): string {
  const value = parseIPv4(ip)
  if (value === null) throw new Error(`IPv4 inválida: ${ip}`)
  return [24, 16, 8, 0]
    .map((shift) => (Math.floor(value / 2 ** shift) % 256).toString(2).padStart(8, '0'))
    .join('.')
}

export interface BinarySplit {
  /** Bits de red (los primeros `prefix` bits), con los puntos de octeto. */
  network: string
  /** Bits de host (los 32 − `prefix` restantes), con los puntos de octeto. */
  host: string
}

/**
 * Separa la representación binaria en parte de red y parte de host.
 * El corte puede caer dentro de un octeto; si cae justo en un límite,
 * el punto queda al final de la parte de red.
 */
export function splitBinary(ip: string, prefix: number): BinarySplit {
  if (!Number.isInteger(prefix) || prefix < 0 || prefix > 32) {
    throw new Error(`Prefijo inválido: ${prefix}`)
  }
  const dotted = toBinaryOctets(ip)
  // Índice en la cadena con puntos: cada 8 bits hay un punto extra.
  const dotsBefore = prefix === 0 ? 0 : Math.floor((prefix - 1) / 8)
  let cut = prefix + dotsBefore
  if (prefix > 0 && prefix < 32 && prefix % 8 === 0) cut += 1 // incluye el punto en la red
  return { network: dotted.slice(0, cut), host: dotted.slice(cut) }
}
