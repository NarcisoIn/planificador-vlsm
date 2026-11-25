import { formatInt, formatPercent } from '@/lib/format'
import type { PlanSuccess } from '@/lib/types'
import { cn } from '@/lib/utils'

interface Stat {
  label: string
  value: string
  detail: string
  className?: string
}

export function SummaryStats({ plan }: { plan: PlanSuccess }) {
  const { summary, base } = plan
  const stats: Stat[] = [
    {
      label: 'Red base',
      value: base.cidr,
      detail: `${formatInt(base.totalAddresses)} direcciones`,
      className: 'col-span-2 sm:col-span-4 xl:col-span-1',
    },
    {
      label: 'Asignadas',
      value: formatInt(summary.allocatedAddresses),
      detail: `${plan.subnets.length} subredes`,
    },
    {
      label: 'Libres',
      value: formatInt(summary.freeAddresses),
      detail: `${plan.free.length} ${plan.free.length === 1 ? 'bloque' : 'bloques'}`,
    },
    {
      label: 'Uso de la red base',
      value: formatPercent(summary.baseUsagePercent),
      detail: 'Asignadas / total',
    },
    {
      label: 'Aprovechamiento',
      value: formatPercent(summary.blockEfficiencyPercent),
      detail: 'Hosts planeados / asignadas',
    },
  ]

  return (
    <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-md border border-border bg-border sm:grid-cols-4 xl:grid-cols-5">
      {stats.map((stat) => (
        <div key={stat.label} className={cn('bg-surface px-4 py-3', stat.className)}>
          <dt className="text-xs font-medium text-fg-muted">{stat.label}</dt>
          <dd className="mt-1 font-data text-lg font-semibold whitespace-nowrap">{stat.value}</dd>
          <dd className="text-xs text-fg-muted">{stat.detail}</dd>
        </div>
      ))}
    </dl>
  )
}
