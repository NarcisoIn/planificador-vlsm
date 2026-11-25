/* Segmentos de la barra del espacio de direcciones (lógica pura). */
import { parseCidr } from './ipv4'
import type { PlanSuccess } from './types'

export interface Segment {
  key: string
  kind: 'subnet' | 'free'
  /** Índice en orden de asignación (solo subredes). */
  order: number
  name: string
  cidr: string
  start: number
  size: number
}

/** Une subredes y bloques libres y los ordena por dirección. */
export function buildSegments(plan: PlanSuccess): Segment[] {
  const subnets = plan.subnets.flatMap((subnet, order) => {
    const parsed = parseCidr(subnet.cidr)
    return parsed
      ? [{ key: `s-${order}`, kind: 'subnet' as const, order, name: subnet.name, cidr: subnet.cidr, start: parsed.network, size: parsed.size }]
      : []
  })
  const free = plan.free.flatMap((cidr, i) => {
    const parsed = parseCidr(cidr)
    return parsed
      ? [{ key: `f-${i}`, kind: 'free' as const, order: -1, name: 'Libre', cidr, start: parsed.network, size: parsed.size }]
      : []
  })
  return [...subnets, ...free].sort((a, b) => a.start - b.start)
}
