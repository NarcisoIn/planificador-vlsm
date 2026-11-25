import { ChevronDown, ChevronRight } from 'lucide-react'
import { Fragment, useState } from 'react'
import { Button } from '@/components/ui/button'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { formatInt } from '@/lib/format'
import { cn } from '@/lib/utils'
import type { PlanSuccess } from '@/lib/types'
import { BinaryDetail } from './BinaryDetail'
import { CopyButton } from './CopyButton'

const COLUMN_COUNT = 10

/** Tabla de subredes en orden de asignación, con detalle binario expandible por fila. */
export function SubnetsTable({ plan }: { plan: PlanSuccess }) {
  const [expanded, setExpanded] = useState<ReadonlySet<number>>(() => new Set())

  const toggle = (index: number) =>
    setExpanded((current) => {
      const next = new Set(current)
      if (next.has(index)) next.delete(index)
      else next.add(index)
      return next
    })

  return (
    <section aria-labelledby="subnets-title" className="rounded-md border border-border bg-surface">
      <div className="px-4 pt-4">
        <h3 id="subnets-title" className="text-base font-semibold">
          Subredes
        </h3>
        <p className="mt-1 text-xs text-fg-muted">
          En orden de asignación: primero el bloque mayor. Expande una fila para ver la red, la
          máscara y el broadcast en binario.
        </p>
      </div>
      <Table className="mt-3 min-w-[1040px]">
        <TableHeader className="bg-muted">
          <TableRow className="hover:bg-transparent">
            <TableHead className="sticky left-0 z-10 w-10 bg-muted">
              <span className="sr-only">Detalle</span>
            </TableHead>
            <TableHead className="sticky left-10 z-10 bg-muted">Nombre</TableHead>
            <TableHead className="text-right">Hosts sol. / plan.</TableHead>
            <TableHead>CIDR</TableHead>
            <TableHead>Máscara</TableHead>
            <TableHead>Primer host</TableHead>
            <TableHead>Último host</TableHead>
            <TableHead>Broadcast</TableHead>
            <TableHead className="text-right">Utilizables</TableHead>
            <TableHead className="text-right">Sobrantes</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {plan.subnets.map((subnet, index) => {
            const isOpen = expanded.has(index)
            const detailId = `subnet-${index}-detail`
            // Las celdas fijas necesitan fondo propio para tapar lo que se desplaza debajo.
            const stickyBg = isOpen ? 'bg-muted' : 'bg-surface group-hover/row:bg-muted'
            return (
              <Fragment key={subnet.cidr}>
                <TableRow className={cn('group/row', isOpen && 'bg-muted')}>
                  <TableCell className={cn('sticky left-0 z-10 w-10', stickyBg)}>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      aria-expanded={isOpen}
                      aria-controls={isOpen ? detailId : undefined}
                      aria-label={`${isOpen ? 'Ocultar' : 'Ver'} binario de ${subnet.name}`}
                      onClick={() => toggle(index)}
                    >
                      {isOpen ? <ChevronDown aria-hidden /> : <ChevronRight aria-hidden />}
                    </Button>
                  </TableCell>
                  <TableCell className={cn('sticky left-10 z-10 font-medium', stickyBg)}>{subnet.name}</TableCell>
                  <TableCell className="text-right font-data">
                    {formatInt(subnet.requestedHosts)} / {formatInt(subnet.plannedHosts)}
                  </TableCell>
                  <TableCell>
                    <span className="inline-flex items-center gap-1">
                      <span className="font-data font-medium">{subnet.cidr}</span>
                      <CopyButton value={subnet.cidr} label={`CIDR de ${subnet.name}`} />
                    </span>
                  </TableCell>
                  <TableCell className="font-data">{subnet.mask}</TableCell>
                  <TableCell className="font-data">{subnet.firstHost}</TableCell>
                  <TableCell className="font-data">{subnet.lastHost}</TableCell>
                  <TableCell className="font-data">{subnet.broadcast}</TableCell>
                  <TableCell className="text-right font-data">{formatInt(subnet.usableAddresses)}</TableCell>
                  <TableCell className="text-right font-data">{formatInt(subnet.spareAddresses)}</TableCell>
                </TableRow>
                {isOpen && (
                  <TableRow id={detailId} className="bg-muted hover:bg-muted">
                    <TableCell colSpan={COLUMN_COUNT} className="p-0 whitespace-normal">
                      <BinaryDetail subnet={subnet} />
                    </TableCell>
                  </TableRow>
                )}
              </Fragment>
            )
          })}
        </TableBody>
      </Table>
    </section>
  )
}
