/* Formato de números para la interfaz (es-MX). */
const integer = new Intl.NumberFormat('es-MX')
const percent = new Intl.NumberFormat('es-MX', { minimumFractionDigits: 0, maximumFractionDigits: 2 })

export function formatInt(value: number): string {
  return integer.format(value)
}

export function formatPercent(value: number): string {
  return `${percent.format(value)} %`
}
