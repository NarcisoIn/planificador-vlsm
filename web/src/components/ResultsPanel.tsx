import { FileJson, FileSpreadsheet, Loader2 } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { planToCsv } from '@/lib/csv'
import { downloadText, planFileBase } from '@/lib/download'
import type { PlanError, PlanSuccess } from '@/lib/types'
import { AddressSpaceBar } from './AddressSpaceBar'
import { EmptyState } from './EmptyState'
import { ErrorAlert } from './ErrorAlert'
import { FreeBlocks } from './FreeBlocks'
import { SubnetsTable } from './SubnetsTable'
import { SummaryStats } from './SummaryStats'

export type ResultsState =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'success'; plan: PlanSuccess; demo: boolean }
  | { status: 'domain-error'; error: PlanError; fieldLabel?: string }
  | { status: 'server-error'; error: PlanError }

interface ResultsPanelProps {
  state: ResultsState
  onGoToField: () => void
  onRetry: () => void
}

export function ResultsPanel({ state, onGoToField, onRetry }: ResultsPanelProps) {
  return (
    <section aria-labelledby="results-title" aria-busy={state.status === 'loading'} className="min-w-0">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <h2 id="results-title" className="text-lg font-semibold">
            Resultados
          </h2>
          {state.status === 'success' && state.demo && <DemoBadge />}
        </div>
        {state.status === 'success' && <ExportActions plan={state.plan} />}
      </div>

      <div className="mt-4 grid grid-cols-[minmax(0,1fr)] gap-4" aria-live="polite">
        {state.status === 'idle' && <EmptyState />}
        {state.status === 'loading' && (
          <div className="flex items-center justify-center gap-2 rounded-md border border-border bg-surface px-6 py-16 text-sm text-fg-muted">
            <Loader2 className="size-4 animate-spin" aria-hidden />
            Calculando el plan…
          </div>
        )}
        {state.status === 'domain-error' && (
          <ErrorAlert
            code={state.error.code}
            message={state.error.message}
            fieldLabel={state.fieldLabel}
            onGoToField={state.error.field ? onGoToField : undefined}
          />
        )}
        {state.status === 'server-error' && (
          <ErrorAlert code={state.error.code} message={state.error.message} onRetry={onRetry} />
        )}
        {state.status === 'success' && (
          <>
            <SummaryStats plan={state.plan} />
            <AddressSpaceBar plan={state.plan} />
            <SubnetsTable plan={state.plan} />
            <FreeBlocks free={state.plan.free} />
            <p className="text-xs text-fg-muted">
              Calculado por el motor VLSM versión <span className="font-data">{state.plan.engineVersion}</span>.
            </p>
          </>
        )}
      </div>
    </section>
  )
}

export function DemoBadge() {
  return (
    <Badge variant="outline" className="border-warning bg-warning-soft text-warning">
      Datos de demostración
    </Badge>
  )
}

function ExportActions({ plan }: { plan: PlanSuccess }) {
  const fileBase = planFileBase(plan.base.cidr)
  return (
    <div className="flex flex-wrap gap-2">
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={() =>
          // BOM para que las hojas de cálculo reconozcan UTF-8 (acentos).
          downloadText(`${fileBase}.csv`, `﻿${planToCsv(plan)}`, 'text/csv;charset=utf-8')
        }
      >
        <FileSpreadsheet aria-hidden />
        Exportar CSV
      </Button>
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={() =>
          downloadText(`${fileBase}.json`, `${JSON.stringify(plan, null, 2)}\n`, 'application/json')
        }
      >
        <FileJson aria-hidden />
        Descargar JSON
      </Button>
    </div>
  )
}
