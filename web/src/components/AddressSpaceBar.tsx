import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { formatInt, formatPercent } from '@/lib/format'
import { formatIPv4, parseCidr } from '@/lib/ipv4'
import { buildSegments, type Segment } from '@/lib/segments'
import type { PlanSuccess } from '@/lib/types'
import { cn } from '@/lib/utils'

/*
 * Barra proporcional de la red base. Las subredes ciclan cuatro tonos del acento
 * (en orden de asignación) y lo libre usa un neutro; cada segmento lleva etiqueta,
 * leyenda y tooltip, y es enfocable con el teclado.
 */

const SEGMENT_CLASSES = [
  'bg-seg-1 text-seg-1-fg',
  'bg-seg-2 text-seg-2-fg',
  'bg-seg-3 text-seg-3-fg',
  'bg-seg-4 text-seg-4-fg',
] as const

const SWATCH_CLASSES = ['bg-seg-1', 'bg-seg-2', 'bg-seg-3', 'bg-seg-4'] as const

/** Fracción mínima del total para escribir la etiqueta dentro del segmento. */
const LABEL_MIN_FRACTION = 0.07

function segmentClass(segment: Segment): string {
  return segment.kind === 'free'
    ? 'bg-seg-free text-seg-free-fg'
    : (SEGMENT_CLASSES[segment.order % SEGMENT_CLASSES.length] ?? SEGMENT_CLASSES[0])
}

export function AddressSpaceBar({ plan }: { plan: PlanSuccess }) {
  const total = plan.base.totalAddresses
  const segments = buildSegments(plan)
  const base = parseCidr(plan.base.cidr)
  const first = base ? formatIPv4(base.network) : ''
  const last = base ? formatIPv4(base.network + base.size - 1) : ''

  return (
    <section aria-labelledby="space-title" className="rounded-md border border-border bg-surface p-4">
      <h3 id="space-title" className="text-base font-semibold">
        Espacio de direcciones
      </h3>
      <p className="mt-1 text-xs text-fg-muted">
        Cada segmento es proporcional a su bloque dentro de {plan.base.cidr}. Pasa el puntero o
        enfoca un segmento para ver el detalle.
      </p>

      <div
        role="list"
        aria-label={`Distribución de ${plan.base.cidr}`}
        className="mt-3 flex h-10 w-full overflow-hidden rounded-sm border border-border bg-seg-free"
      >
        {segments.map((segment, i) => {
          const fraction = segment.size / total
          const description = `${segment.name}: ${segment.cidr}, ${formatInt(segment.size)} direcciones (${formatPercent(
            Math.round(fraction * 10000) / 100,
          )})`
          return (
            <div
              key={segment.key}
              role="listitem"
              className="flex min-w-1 basis-0"
              style={{ flexGrow: segment.size }}
            >
              <Tooltip>
                <TooltipTrigger asChild>
                  <button
                    type="button"
                    aria-label={description}
                    className={cn(
                      'flex h-full w-full min-w-0 items-center justify-center overflow-hidden px-1 text-xs font-medium focus-visible:outline-offset-[-2px]',
                      i > 0 && 'border-l border-surface',
                      segmentClass(segment),
                    )}
                  >
                    {fraction >= LABEL_MIN_FRACTION && (
                      <span className="truncate" aria-hidden>
                        {segment.name}
                      </span>
                    )}
                  </button>
                </TooltipTrigger>
                <TooltipContent>
                  <p className="font-semibold">{segment.name}</p>
                  <p className="font-data">{segment.cidr}</p>
                  <p className="text-fg-muted">
                    {formatInt(segment.size)} direcciones · {formatPercent(Math.round(fraction * 10000) / 100)}
                  </p>
                </TooltipContent>
              </Tooltip>
            </div>
          )
        })}
      </div>
      <div className="mt-1 flex justify-between font-data text-xs text-fg-muted">
        <span>{first}</span>
        <span>{last}</span>
      </div>

      <ul aria-label="Leyenda" className="mt-3 flex flex-wrap gap-x-4 gap-y-2 text-xs">
        {plan.subnets.map((subnet, order) => (
          <li key={subnet.cidr} className="flex items-center gap-2">
            <span
              aria-hidden
              className={cn('size-3 shrink-0 rounded-[2px]', SWATCH_CLASSES[order % SWATCH_CLASSES.length])}
            />
            <span className="font-medium">{subnet.name}</span>
            <span className="font-data text-fg-muted">{subnet.cidr}</span>
          </li>
        ))}
        <li className="flex items-center gap-2">
          <span aria-hidden className="size-3 shrink-0 rounded-[2px] border border-fg-subtle bg-seg-free" />
          <span className="font-medium">Libre</span>
          <span className="font-data text-fg-muted">{formatInt(plan.summary.freeAddresses)} direcciones</span>
        </li>
      </ul>
    </section>
  )
}
