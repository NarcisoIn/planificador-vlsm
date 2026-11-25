/*
 * Casos de demostración: se importan desde ../examples/*.json en tiempo de build.
 * Todos son ficticios (rangos privados RFC 1918).
 */
import { planRequestSchema, type PlanRequest } from './schema'

export interface Example {
  id: string
  label: string
  request: PlanRequest
}

const modules = import.meta.glob<unknown>('../../../examples/*.json', {
  eager: true,
  import: 'default',
})

function labelFromId(id: string): string {
  const text = id.replace(/[-_]+/g, ' ')
  return text.charAt(0).toUpperCase() + text.slice(1)
}

export const EXAMPLES: readonly Example[] = Object.entries(modules)
  .map(([path, data]) => {
    const id = path.split('/').pop()?.replace(/\.json$/, '') ?? path
    return { id, label: labelFromId(id), request: planRequestSchema.parse(data) }
  })
  .sort((a, b) => a.id.localeCompare(b.id))
