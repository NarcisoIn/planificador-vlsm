import { Plus, Trash2 } from 'lucide-react'
import { Fragment } from 'react'
import { useFieldArray, useFormContext } from 'react-hook-form'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'
import {
  emptyRequirement,
  LIMITS,
  type PlanFormOutput,
  type PlanFormValues,
} from '@/lib/schema'
import { FieldError } from './FieldError'

export interface RowError {
  index: number
  message: string
}

interface RequirementsEditorProps {
  /** Error de la API que señala un requerimiento completo (field = "requirements[i]"). */
  rowError: RowError | null
}

type Column = 'name' | 'hosts' | 'growthPercent'

/** Tabla editable de requerimientos: nombre, hosts y holgura propia. */
export function RequirementsEditor({ rowError }: RequirementsEditorProps) {
  const {
    control,
    register,
    formState: { errors },
  } = useFormContext<PlanFormValues, unknown, PlanFormOutput>()
  const { fields, append, remove } = useFieldArray({ control, name: 'requirements' })
  const listError = errors.requirements?.root?.message ?? errors.requirements?.message
  const atLimit = fields.length >= LIMITS.maxRequirements

  return (
    <fieldset className="min-w-0">
      <div className="flex items-baseline justify-between gap-2">
        <legend className="text-sm font-medium">Requerimientos</legend>
        <span className="text-xs text-fg-muted">
          {fields.length} de {LIMITS.maxRequirements}
        </span>
      </div>
      <p className="mt-1 text-xs text-fg-muted">
        Hosts incluye la dirección del router. Un enlace punto a punto necesita 2. La holgura vacía
        (—) usa la global.
      </p>

      <div className="mt-3 overflow-x-auto rounded-md border border-border">
        <table className="w-full min-w-[320px] table-fixed text-sm">
          <thead className="bg-muted text-left text-xs text-fg-muted">
            <tr>
              <th scope="col" className="w-8 px-2 py-2 text-right font-medium">
                #
              </th>
              <th scope="col" className="px-2 py-2 font-medium">
                Nombre
              </th>
              <th scope="col" className="w-20 px-2 py-2 font-medium">
                Hosts
              </th>
              <th scope="col" className="w-20 px-2 py-2 font-medium">
                Holgura %
              </th>
              <th scope="col" className="w-10 px-2 py-2">
                <span className="sr-only">Acciones</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {fields.map((field, index) => {
              const rowErrors = errors.requirements?.[index]
              const isRowError = rowError?.index === index
              const rowErrorId = `req-${index}-row-error`
              const cell = (column: Column) => {
                const message = rowErrors?.[column]?.message
                const errorId = `req-${index}-${column}-error`
                const describedBy =
                  [message ? errorId : null, isRowError ? rowErrorId : null]
                    .filter(Boolean)
                    .join(' ') || undefined
                return { message, errorId, describedBy, invalid: Boolean(message) || isRowError }
              }
              const name = cell('name')
              const hosts = cell('hosts')
              const growth = cell('growthPercent')
              const position = index + 1
              return (
                <Fragment key={field.id}>
                  <tr
                    data-row-error={isRowError || undefined}
                    className={cn(
                      'border-t border-border align-top',
                      isRowError && 'bg-danger-soft',
                    )}
                  >
                    <td className="px-2 py-2 pt-4 text-right font-data text-xs text-fg-muted">
                      {position}
                    </td>
                    <td className="px-2 py-2">
                      <Input
                        id={`requirements.${index}.name`}
                        aria-label={`Nombre del requerimiento ${position}`}
                        autoComplete="off"
                        maxLength={LIMITS.maxNameLength}
                        placeholder="Ej. Ventas"
                        aria-invalid={name.invalid || undefined}
                        aria-describedby={name.describedBy}
                        {...register(`requirements.${index}.name`)}
                      />
                      <FieldError id={name.errorId} message={name.message} />
                    </td>
                    <td className="px-2 py-2">
                      <Input
                        id={`requirements.${index}.hosts`}
                        aria-label={`Hosts del requerimiento ${position}`}
                        autoComplete="off"
                        inputMode="numeric"
                        placeholder="0"
                        className="font-data"
                        aria-invalid={hosts.invalid || undefined}
                        aria-describedby={hosts.describedBy}
                        {...register(`requirements.${index}.hosts`)}
                      />
                      <FieldError id={hosts.errorId} message={hosts.message} />
                    </td>
                    <td className="px-2 py-2">
                      <Input
                        id={`requirements.${index}.growthPercent`}
                        aria-label={`Holgura propia del requerimiento ${position} (%)`}
                        autoComplete="off"
                        inputMode="numeric"
                        placeholder="—"
                        className="font-data"
                        aria-invalid={growth.invalid || undefined}
                        aria-describedby={growth.describedBy}
                        {...register(`requirements.${index}.growthPercent`)}
                      />
                      <FieldError id={growth.errorId} message={growth.message} />
                    </td>
                    <td className="px-2 py-2">
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="text-fg-muted hover:text-danger"
                        aria-label={`Quitar requerimiento ${position}`}
                        title="Quitar"
                        disabled={fields.length === 1}
                        onClick={() => remove(index)}
                      >
                        <Trash2 aria-hidden />
                      </Button>
                    </td>
                  </tr>
                  {isRowError && (
                    <tr className="bg-danger-soft">
                      <td />
                      <td colSpan={4} className="px-2 pb-2">
                        <p id={rowErrorId} className="text-xs text-danger">
                          {rowError.message}
                        </p>
                      </td>
                    </tr>
                  )}
                </Fragment>
              )
            })}
          </tbody>
        </table>
      </div>
      {listError && <FieldError id="requirements-error" message={listError} />}

      <Button
        type="button"
        variant="outline"
        size="sm"
        className="mt-3"
        disabled={atLimit}
        onClick={() => append(emptyRequirement())}
      >
        <Plus aria-hidden />
        Agregar requerimiento
      </Button>
    </fieldset>
  )
}
