import { splitBinary } from '@/lib/ipv4'
import type { Subnet } from '@/lib/types'

interface BinaryLineProps {
  label: string
  address: string
  prefix: number
}

/** Una dirección en binario: la parte de red en negritas y la de host separada por "|". */
function BinaryLine({ label, address, prefix }: BinaryLineProps) {
  const { network, host } = splitBinary(address, prefix)
  return (
    <div className="contents">
      <dt className="text-xs font-medium text-fg-muted">{label}</dt>
      <dd className="font-data text-sm whitespace-nowrap">{address}</dd>
      <dd className="font-data text-sm break-all">
        <span className="sr-only">Bits de red: </span>
        <span className="font-semibold text-fg">{network}</span>
        <span aria-hidden className="mx-1 text-fg-subtle">
          |
        </span>
        <span className="sr-only">. Bits de host: </span>
        <span className="text-fg-muted">{host}</span>
      </dd>
    </div>
  )
}

export function BinaryDetail({ subnet }: { subnet: Subnet }) {
  const hostBits = 32 - subnet.prefix
  return (
    <div className="px-4 py-3">
      <p className="text-xs text-fg-muted">
        /{subnet.prefix}: <span className="font-semibold text-fg">{subnet.prefix} bits de red</span>{' '}
        | {hostBits} bits de host. Wildcard <span className="font-data">{subnet.wildcard}</span>.
      </p>
      <dl className="mt-2 grid grid-cols-1 gap-x-4 gap-y-1 sm:grid-cols-[auto_auto_minmax(0,1fr)] sm:items-baseline sm:gap-y-2">
        <BinaryLine label="Red" address={subnet.network} prefix={subnet.prefix} />
        <BinaryLine label="Máscara" address={subnet.mask} prefix={subnet.prefix} />
        <BinaryLine label="Broadcast" address={subnet.broadcast} prefix={subnet.prefix} />
      </dl>
    </div>
  )
}
