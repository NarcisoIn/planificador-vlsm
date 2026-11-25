import { formatInt } from '@/lib/format'
import { parseCidr } from '@/lib/ipv4'
import { CopyButton } from './CopyButton'

/** Bloques libres restantes (CIDR alineados lo más grandes posible). */
export function FreeBlocks({ free }: { free: readonly string[] }) {
  return (
    <section aria-labelledby="free-title" className="rounded-md border border-border bg-surface p-4">
      <h3 id="free-title" className="text-base font-semibold">
        Espacio libre
      </h3>
      {free.length === 0 ? (
        <p className="mt-2 text-sm text-fg-muted">No queda espacio libre en la red base.</p>
      ) : (
        <ul className="mt-2 flex flex-wrap gap-2">
          {free.map((cidr) => (
            <li
              key={cidr}
              className="inline-flex items-center gap-1 rounded-sm border border-border py-0.5 pr-1 pl-2 text-sm"
            >
              <span className="font-data font-medium">{cidr}</span>
              <span className="text-xs text-fg-muted">
                ({formatInt(parseCidr(cidr)?.size ?? 0)})
              </span>
              <CopyButton value={cidr} label={`bloque libre ${cidr}`} />
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
