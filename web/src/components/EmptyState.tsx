import { Network } from 'lucide-react'

export function EmptyState() {
  return (
    <div className="flex flex-col items-center justify-center gap-3 rounded-md border border-dashed border-border bg-surface px-6 py-16 text-center">
      <Network className="size-8 text-fg-subtle" aria-hidden />
      <h2 className="text-base font-semibold">Aún no hay un plan</h2>
      <p className="max-w-md text-sm text-fg-muted">
        Captura la red base y los requerimientos y presiona{' '}
        <span className="font-medium text-fg">Calcular plan</span>. Aquí verás el resumen, la barra
        del espacio de direcciones y la tabla de subredes. Para una demostración rápida, usa{' '}
        <span className="font-medium text-fg">Ejemplos</span> en el encabezado.
      </p>
    </div>
  )
}
