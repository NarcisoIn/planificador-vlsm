import { CircleAlert, Crosshair, RotateCw } from 'lucide-react'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import type { ErrorCode } from '@/lib/types'

const TITLES: Record<ErrorCode, string> = {
  INVALID_INPUT: 'Entrada inválida',
  INVALID_BASE: 'Red base inválida',
  DUPLICATE_NAME: 'Nombre repetido',
  HOSTS_TOO_LARGE: 'Un requerimiento no cabe en toda la red base',
  DOES_NOT_FIT: 'El plan no cabe en la red base',
  INTERNAL_ERROR: 'Error del servidor',
}

interface ErrorAlertProps {
  code: ErrorCode
  /** Mensaje de la API; se muestra tal cual. */
  message: string
  /** Texto del campo señalado (por ejemplo "Requerimiento 4: Bodega"). */
  fieldLabel?: string
  onGoToField?: () => void
  onRetry?: () => void
}

export function ErrorAlert({ code, message, fieldLabel, onGoToField, onRetry }: ErrorAlertProps) {
  return (
    <Alert variant="destructive" className="border-danger bg-danger-soft text-danger">
      <CircleAlert aria-hidden />
      <AlertTitle className="font-semibold">{TITLES[code]}</AlertTitle>
      <AlertDescription className="text-danger">
        <p>{message}</p>
        {fieldLabel && <p className="mt-1 text-xs">Campo señalado: {fieldLabel}</p>}
        {(onGoToField || onRetry) && (
          <div className="mt-3 flex flex-wrap gap-2">
            {onGoToField && (
              <Button type="button" variant="outline" size="sm" onClick={onGoToField}>
                <Crosshair aria-hidden />
                Ir al campo
              </Button>
            )}
            {onRetry && (
              <Button type="button" variant="outline" size="sm" onClick={onRetry}>
                <RotateCw aria-hidden />
                Reintentar
              </Button>
            )}
          </div>
        )}
      </AlertDescription>
    </Alert>
  )
}
