import { zodResolver } from '@hookform/resolvers/zod'
import { Calculator, Eraser, Loader2 } from 'lucide-react'
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { FormProvider, useForm } from 'react-hook-form'
import { BaseNetworkForm } from '@/components/BaseNetworkForm'
import { RequirementsEditor, type RowError } from '@/components/RequirementsEditor'
import { DemoBadge, ResultsPanel, type ResultsState } from '@/components/ResultsPanel'
import { ThemeToggle } from '@/components/ThemeToggle'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { fetchHealth, requestPlan, type HealthStatus } from '@/lib/api'
import { EXAMPLES } from '@/lib/examples'
import { parseFieldPath, type FieldTarget } from '@/lib/fieldPath'
import {
  emptyFormValues,
  planFormSchema,
  toFormValues,
  toPlanRequest,
  type PlanFormOutput,
  type PlanFormValues,
  type PlanRequest,
} from '@/lib/schema'
import type { PlanError } from '@/lib/types'

const MOCK_API = import.meta.env.VITE_MOCK_API === '1'

/** Id del control al que apunta el `field` del error, para enfocarlo. */
function controlIdFor(target: FieldTarget): string {
  switch (target.kind) {
    case 'baseNetwork':
      return 'baseNetwork'
    case 'growthPercent':
      return 'growthPercent'
    case 'requirements':
      return 'requirements.0.name'
    case 'requirement':
      return `requirements.${target.index}.${target.column ?? 'name'}`
  }
}

export default function App() {
  const form = useForm<PlanFormValues, unknown, PlanFormOutput>({
    resolver: zodResolver(planFormSchema),
    defaultValues: emptyFormValues(),
    mode: 'onSubmit',
    reValidateMode: 'onChange',
  })
  const [results, setResults] = useState<ResultsState>({ status: 'idle' })
  const [rowError, setRowError] = useState<RowError | null>(null)
  const [demoId, setDemoId] = useState<string | null>(null)
  const [health, setHealth] = useState<HealthStatus | null>(null)
  const errorTarget = useRef<FieldTarget | null>(null)
  const lastRequest = useRef<PlanRequest | null>(null)
  const inflight = useRef<AbortController | null>(null)

  useEffect(() => {
    const controller = new AbortController()
    fetchHealth(controller.signal).then(setHealth, () => undefined)
    return () => controller.abort()
  }, [])

  // El resaltado de fila que viene de la API se quita en cuanto el usuario edita.
  useEffect(() => {
    return form.subscribe({ formState: { values: true }, callback: () => setRowError(null) })
  }, [form])

  const focusTarget = useCallback(() => {
    const target = errorTarget.current
    if (!target) return
    const element = document.getElementById(controlIdFor(target))
    if (element instanceof HTMLElement) {
      element.focus()
      element.scrollIntoView({ block: 'center', behavior: 'auto' })
    }
  }, [])

  /** Marca en el formulario el control que señala el `field` del error. */
  const markField = useCallback(
    (error: PlanError): string | undefined => {
      const target = parseFieldPath(error.field)
      errorTarget.current = target
      if (!target) return undefined
      const values = form.getValues()
      switch (target.kind) {
        case 'baseNetwork':
          form.setError('baseNetwork', { type: 'server', message: error.message })
          return 'Red base'
        case 'growthPercent':
          form.setError('growthPercent', { type: 'server', message: error.message })
          return 'Holgura global'
        case 'requirements':
          form.setError('requirements', { type: 'server', message: error.message })
          return 'Requerimientos'
        case 'requirement': {
          const name = values.requirements[target.index]?.name.trim()
          const label = `Requerimiento ${target.index + 1}${name ? `: ${name}` : ''}`
          if (target.column) {
            form.setError(`requirements.${target.index}.${target.column}`, {
              type: 'server',
              message: error.message,
            })
          } else {
            setRowError({ index: target.index, message: error.message })
          }
          return label
        }
      }
    },
    [form],
  )

  const runPlan = useCallback(
    async (request: PlanRequest, demo: boolean) => {
      inflight.current?.abort()
      const controller = new AbortController()
      inflight.current = controller
      lastRequest.current = request
      setRowError(null)
      errorTarget.current = null
      setResults({ status: 'loading' })
      try {
        const result = await requestPlan(request, controller.signal)
        if (controller.signal.aborted) return
        if (result.kind === 'success') {
          setResults({ status: 'success', plan: result.plan, demo })
        } else if (result.kind === 'domain-error') {
          // setRowError se aplica después de que el watch del formulario haya disparado.
          const fieldLabel = markField(result.error)
          setResults({ status: 'domain-error', error: result.error, fieldLabel })
          window.setTimeout(focusTarget, 0)
        } else {
          setResults({ status: 'server-error', error: result.error })
        }
      } catch (cause) {
        if (cause instanceof DOMException && cause.name === 'AbortError') return
        setResults({
          status: 'server-error',
          error: { code: 'INTERNAL_ERROR', message: 'Ocurrió un error inesperado al calcular el plan.' },
        })
      } finally {
        if (inflight.current === controller) inflight.current = null
      }
    },
    [markField, focusTarget],
  )

  // Si la validación local falla, RHF enfoca el primer control inválido y no se llama a la API.
  const onSubmit = (event: FormEvent<HTMLFormElement>) =>
    form.handleSubmit((values) => runPlan(toPlanRequest(values), demoId !== null))(event)

  const loadExample = (id: string) => {
    const example = EXAMPLES.find((e) => e.id === id)
    if (!example) return
    inflight.current?.abort()
    form.reset(toFormValues(example.request))
    setDemoId(example.id)
    setRowError(null)
    setResults({ status: 'idle' })
  }

  const clearAll = () => {
    inflight.current?.abort()
    form.reset(emptyFormValues())
    setDemoId(null)
    setRowError(null)
    setResults({ status: 'idle' })
    document.getElementById('baseNetwork')?.focus()
  }

  const retry = () => {
    if (lastRequest.current) void runPlan(lastRequest.current, demoId !== null)
  }

  const loading = results.status === 'loading'

  return (
    <div className="min-h-dvh bg-bg">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-50 focus:rounded-sm focus:bg-surface focus:px-3 focus:py-2 focus:text-sm"
      >
        Saltar al contenido
      </a>
      <header className="border-b border-border bg-surface">
        <div className="mx-auto flex max-w-screen-2xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div>
            <h1 className="text-xl font-semibold">Planificador VLSM</h1>
            <p className="text-xs text-fg-muted">
              Direccionamiento IPv4 con VLSM · módulo de direccionamiento del BSS
            </p>
          </div>
          <div className="flex items-center gap-2">
            {MOCK_API && (
              <Badge variant="outline" className="border-border text-fg-muted">
                API simulada
              </Badge>
            )}
            {health && (
              <Badge
                variant="outline"
                className={
                  health.status === 'ok'
                    ? 'border-border text-fg-muted'
                    : 'border-warning bg-warning-soft text-warning'
                }
              >
                {health.status === 'ok' ? `Motor ${health.engineVersion}` : 'Motor no disponible'}
              </Badge>
            )}
            <ThemeToggle />
          </div>
        </div>
      </header>

      <main
        id="main"
        className="mx-auto grid max-w-screen-2xl grid-cols-[minmax(0,1fr)] gap-6 px-4 py-6 sm:px-6 lg:grid-cols-[minmax(0,400px)_minmax(0,1fr)] xl:grid-cols-[minmax(0,440px)_minmax(0,1fr)] lg:items-start"
      >
        <FormProvider {...form}>
          <form
            noValidate
            onSubmit={onSubmit}
            aria-labelledby="input-title"
            className="grid gap-6 rounded-md border border-border bg-surface p-4 sm:p-6"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 id="input-title" className="text-lg font-semibold">
                Entrada
              </h2>
              {demoId && <DemoBadge />}
            </div>

            <div>
              <Label htmlFor="example-select">Cargar ejemplo</Label>
              <Select value={demoId ?? ''} onValueChange={loadExample}>
                <SelectTrigger id="example-select" className="mt-2 w-full">
                  <SelectValue placeholder="Elige un caso de demostración" />
                </SelectTrigger>
                <SelectContent position="popper">
                  {EXAMPLES.map((example) => (
                    <SelectItem key={example.id} value={example.id}>
                      {example.label}
                      <span className="font-data text-xs text-fg-muted">
                        {example.request.baseNetwork}
                      </span>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="mt-1 text-xs text-fg-muted">
                Casos ficticios con rangos privados RFC 1918.
              </p>
            </div>

            <BaseNetworkForm />
            <RequirementsEditor rowError={rowError} />

            <div className="flex flex-wrap gap-2 border-t border-border pt-4">
              <Button type="submit" disabled={loading}>
                {loading ? <Loader2 className="animate-spin" aria-hidden /> : <Calculator aria-hidden />}
                {loading ? 'Calculando…' : 'Calcular plan'}
              </Button>
              <Button type="button" variant="outline" onClick={clearAll}>
                <Eraser aria-hidden />
                Limpiar
              </Button>
            </div>
          </form>
        </FormProvider>

        <ResultsPanel state={results} onGoToField={focusTarget} onRetry={retry} />
      </main>
    </div>
  )
}
