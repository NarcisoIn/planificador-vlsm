/*
 * Traduce el `field` de un error de la API (por ejemplo "requirements[3].hosts")
 * a un destino en el formulario.
 */
export type FieldTarget =
  | { kind: 'baseNetwork' }
  | { kind: 'growthPercent' }
  | { kind: 'requirements' }
  | { kind: 'requirement'; index: number; column: 'name' | 'hosts' | 'growthPercent' | null }

const REQUIREMENT = /^requirements\[(\d+)\](?:\.(name|hosts|growthPercent))?$/

export function parseFieldPath(field: string | undefined): FieldTarget | null {
  if (!field) return null
  if (field === 'baseNetwork') return { kind: 'baseNetwork' }
  if (field === 'growthPercent') return { kind: 'growthPercent' }
  if (field === 'requirements') return { kind: 'requirements' }
  const match = REQUIREMENT.exec(field)
  if (!match) return null
  const column = (match[2] ?? null) as 'name' | 'hosts' | 'growthPercent' | null
  return { kind: 'requirement', index: Number(match[1]), column }
}
