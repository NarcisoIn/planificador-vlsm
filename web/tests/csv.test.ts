import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { CSV_HEADERS, escapeCsvCell, planToCsv } from '../src/lib/csv'
import { planSuccessSchema } from '../src/lib/schema'

describe('escapeCsvCell', () => {
  it('deja intactos los valores normales', () => {
    expect(escapeCsvCell('Ventas')).toBe('Ventas')
    expect(escapeCsvCell(126)).toBe('126')
    expect(escapeCsvCell('192.168.50.0/25')).toBe('192.168.50.0/25')
  })

  it.each(['=', '+', '-', '@'])('neutraliza fórmulas que empiezan con %s', (char) => {
    expect(escapeCsvCell(`${char}SUM(A1:A2)`)).toBe(`'${char}SUM(A1:A2)`)
  })

  it('neutraliza tabulador y retorno de carro iniciales', () => {
    expect(escapeCsvCell('\tx')).toBe(`'\tx`)
    expect(escapeCsvCell('\rx')).toBe(`"'\rx"`)
  })

  it('un signo en medio del texto no se toca', () => {
    expect(escapeCsvCell('Sala A-1 = principal')).toBe('Sala A-1 = principal')
  })

  it('entrecomilla comas, comillas y saltos de línea', () => {
    expect(escapeCsvCell('Norte, torre A')).toBe('"Norte, torre A"')
    expect(escapeCsvCell('Sala "B"')).toBe('"Sala ""B"""')
    expect(escapeCsvCell('a\nb')).toBe('"a\nb"')
  })

  it('combina ambos escapes', () => {
    expect(escapeCsvCell('=HYPERLINK("http://x","y")')).toBe(`"'=HYPERLINK(""http://x"",""y"")"`)
  })
})

describe('planToCsv', () => {
  const fixture = JSON.parse(
    readFileSync(new URL('../../contracts/fixtures/empresa.response.json', import.meta.url), 'utf8'),
  )
  const plan = planSuccessSchema.parse(fixture)

  it('una fila por subred más el encabezado, con CRLF', () => {
    const csv = planToCsv(plan)
    const lines = csv.trimEnd().split('\r\n')
    expect(lines).toHaveLength(plan.subnets.length + 1)
    expect(lines[0]).toBe(CSV_HEADERS.join(','))
    expect(lines[1]).toBe(
      'Ventas,100,100,192.168.50.0/25,25,255.255.255.128,0.0.0.127,192.168.50.0,192.168.50.1,192.168.50.126,192.168.50.127,126,26',
    )
  })

  it('protege un nombre malicioso', () => {
    const first = plan.subnets[0]
    if (!first) throw new Error('fixture vacío')
    const malicious = { ...plan, subnets: [{ ...first, name: '=cmd|"/c calc"!A1' }] }
    const line = planToCsv(malicious).split('\r\n')[1] ?? ''
    expect(line.startsWith(`"'=cmd|""/c calc""!A1",`)).toBe(true)
  })
})
