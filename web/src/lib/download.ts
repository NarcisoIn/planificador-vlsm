/* Descarga de archivos generados en el navegador (sin servidor). */
export function downloadText(filename: string, content: string, mime: string): void {
  const blob = new Blob([content], { type: mime })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  link.remove()
  URL.revokeObjectURL(url)
}

/** Nombre de archivo a partir del CIDR base: 192.168.50.0/24 -> plan-vlsm-192.168.50.0_24 */
export function planFileBase(cidr: string): string {
  return `plan-vlsm-${cidr.replace('/', '_')}`
}
