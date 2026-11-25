import { useFormContext } from 'react-hook-form'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import type { PlanFormOutput, PlanFormValues } from '@/lib/schema'
import { FieldError } from './FieldError'

/** Red base en CIDR y holgura global. */
export function BaseNetworkForm() {
  const {
    register,
    formState: { errors },
  } = useFormContext<PlanFormValues, unknown, PlanFormOutput>()
  const baseError = errors.baseNetwork?.message
  const growthError = errors.growthPercent?.message

  return (
    <fieldset className="min-w-0 grid gap-4 sm:grid-cols-[minmax(0,1fr)_140px]">
      <legend className="sr-only">Red base</legend>
      <div>
        <Label htmlFor="baseNetwork">Red base (CIDR)</Label>
        <Input
          id="baseNetwork"
          autoComplete="off"
          spellCheck={false}
          inputMode="decimal"
          placeholder="192.168.0.0/24"
          className="mt-2 font-data"
          aria-invalid={baseError ? true : undefined}
          aria-describedby={baseError ? 'baseNetwork-error' : 'baseNetwork-help'}
          {...register('baseNetwork')}
        />
        {baseError ? (
          <FieldError id="baseNetwork-error" message={baseError} />
        ) : (
          <p id="baseNetwork-help" className="mt-1 text-xs text-fg-muted">
            Bloque privado RFC 1918, alineado y con prefijo /30 o menor.
          </p>
        )}
      </div>
      <div>
        <Label htmlFor="growthPercent">Holgura global (%)</Label>
        <Input
          id="growthPercent"
          autoComplete="off"
          inputMode="numeric"
          placeholder="0"
          className="mt-2 font-data"
          aria-invalid={growthError ? true : undefined}
          aria-describedby={growthError ? 'growthPercent-error' : 'growthPercent-help'}
          {...register('growthPercent')}
        />
        {growthError ? (
          <FieldError id="growthPercent-error" message={growthError} />
        ) : (
          <p id="growthPercent-help" className="mt-1 text-xs text-fg-muted">
            De 0 a 300.
          </p>
        )}
      </div>
    </fieldset>
  )
}
