import { readdirSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { interpretResponse } from '../src/lib/api'
import { parseFieldPath } from '../src/lib/fieldPath'
import {
  emptyFormValues,
  normalizeName,
  planFailureSchema,
  planFormSchema,
  planRequestSchema,
  planSuccessSchema,
  toFormValues,
  toPlanRequest,
} from '../src/lib/schema'

const fixturesDir = new URL('../../contracts/fixtures/', import.meta.url)
const examplesDir = new URL('../../examples/', import.meta.url)
const readJson = (dir: URL, file: string): unknown => JSON.parse(readFileSync(new URL(file, dir), 'utf8'))

describe('planRequestSchema (espejo de plan-request.schema.json)', () => {
  const requests = readdirSync(fixturesDir).filter((f) => f.endsWith('.request.json'))

  it.each(requests)('acepta el fixture %s', (file) => {
    expect(planRequestSchema.safeParse(readJson(fixturesDir, file)).success).toBe(true)
  })

  it.each(readdirSync(examplesDir).filter((f) => f.endsWith('.json')))('acepta el ejemplo %s', (file) => {
    expect(planRequestSchema.safeParse(readJson(examplesDir, file)).success).toBe(true)
  })

  const valid = { baseNetwork: '10.0.0.0/24', requirements: [{ name: 'A', hosts: 1 }] }
  const cases: Array<[string, unknown]> = [
    ['sin requerimientos', { ...valid, requirements: [] }],
    ['IPv4 con cero a la izquierda', { ...valid, baseNetwork: '10.0.00.0/24' }],
    ['sin prefijo', { ...valid, baseNetwork: '10.0.0.0' }],
    ['prefijo /33', { ...valid, baseNetwork: '10.0.0.0/33' }],
    ['hosts 0', { ...valid, requirements: [{ name: 'A', hosts: 0 }] }],
    ['hosts no entero', { ...valid, requirements: [{ name: 'A', hosts: 1.5 }] }],
    ['nombre vacío', { ...valid, requirements: [{ name: '', hosts: 1 }] }],
    ['nombre de 65 caracteres', { ...valid, requirements: [{ name: 'x'.repeat(65), hosts: 1 }] }],
    ['holgura 301', { ...valid, growthPercent: 301 }],
    ['holgura negativa en requerimiento', { ...valid, requirements: [{ name: 'A', hosts: 1, growthPercent: -1 }] }],
    ['propiedad adicional', { ...valid, dhcp: true }],
    ['propiedad adicional en requerimiento', { ...valid, requirements: [{ name: 'A', hosts: 1, kind: 'lan' }] }],
    ['257 requerimientos', { ...valid, requirements: Array.from({ length: 257 }, (_, i) => ({ name: `R${i}`, hosts: 1 })) }],
  ]
  it.each(cases)('rechaza: %s', (_label, value) => {
    expect(planRequestSchema.safeParse(value).success).toBe(false)
  })

  it('acepta los límites', () => {
    expect(
      planRequestSchema.safeParse({
        baseNetwork: '0.0.0.0/0',
        growthPercent: 300,
        requirements: Array.from({ length: 256 }, (_, i) => ({ name: `R${i}`, hosts: 1, growthPercent: 0 })),
      }).success,
    ).toBe(true)
  })
})

describe('esquemas de respuesta (espejo de plan-response.schema.json)', () => {
  it('aceptan los fixtures', () => {
    for (const file of readdirSync(fixturesDir).filter((f) => f.endsWith('.response.json'))) {
      const body = readJson(fixturesDir, file) as { ok: boolean }
      const schema = body.ok ? planSuccessSchema : planFailureSchema
      expect(schema.safeParse(body).success, file).toBe(true)
    }
  })
})

describe('planFormSchema', () => {
  it('convierte el formulario en la solicitud del contrato (ida y vuelta)', () => {
    for (const file of readdirSync(fixturesDir).filter((f) => f.endsWith('.request.json'))) {
      const request = planRequestSchema.parse(readJson(fixturesDir, file))
      const parsed = planFormSchema.parse(toFormValues(request))
      expect(toPlanRequest(parsed)).toEqual(request)
    }
  })

  it('omite la holgura vacía y recorta el texto', () => {
    const parsed = planFormSchema.parse({
      baseNetwork: ' 10.0.0.0/24 ',
      growthPercent: '',
      requirements: [{ name: '  Ventas ', hosts: ' 10 ', growthPercent: '' }],
    })
    expect(toPlanRequest(parsed)).toEqual({
      baseNetwork: '10.0.0.0/24',
      requirements: [{ name: 'Ventas', hosts: 10 }],
    })
  })

  it('marca errores por campo con mensajes en español', () => {
    const result = planFormSchema.safeParse({
      baseNetwork: '10.0.0/24',
      growthPercent: '301',
      requirements: [
        { name: '', hosts: '0', growthPercent: 'x' },
        { name: 'B', hosts: '', growthPercent: '' },
      ],
    })
    expect(result.success).toBe(false)
    const paths = result.error?.issues.map((i) => i.path.join('.'))
    expect(paths).toEqual(
      expect.arrayContaining([
        'baseNetwork',
        'growthPercent',
        'requirements.0.name',
        'requirements.0.hosts',
        'requirements.0.growthPercent',
        'requirements.1.hosts',
      ]),
    )
    const hostsIssue = result.error?.issues.find((i) => i.path.join('.') === 'requirements.0.hosts')
    expect(hostsIssue?.message).toBe('Hosts debe ser al menos 1')
  })

  it('detecta nombres repetidos tras normalizar y marca el segundo', () => {
    expect(normalizeName('  Sector   NORTE ')).toBe('sector norte')
    const result = planFormSchema.safeParse({
      baseNetwork: '10.0.0.0/24',
      growthPercent: '0',
      requirements: [
        { name: 'Sector Norte', hosts: '10', growthPercent: '' },
        { name: 'sector  norte', hosts: '10', growthPercent: '' },
      ],
    })
    expect(result.success).toBe(false)
    expect(result.error?.issues[0]?.path).toEqual(['requirements', 1, 'name'])
  })

  it('el formulario vacío no es válido', () => {
    expect(planFormSchema.safeParse(emptyFormValues()).success).toBe(false)
  })
})

describe('interpretResponse', () => {
  it('200 con plan válido es éxito', () => {
    const body = readJson(fixturesDir, 'empresa.response.json')
    expect(interpretResponse(200, body).kind).toBe('success')
  })

  it('422 con el sobre de error es error de dominio y conserva field', () => {
    const result = interpretResponse(422, readJson(fixturesDir, 'no-cabe.response.json'))
    expect(result).toMatchObject({ kind: 'domain-error', error: { code: 'DOES_NOT_FIT', field: 'requirements[3]' } })
  })

  it('400 con el sobre es error de entrada', () => {
    const body = { ok: false, error: { code: 'INVALID_INPUT', message: 'JSON malformado' } }
    expect(interpretResponse(400, body).kind).toBe('domain-error')
  })

  it('502 es error del servidor con el mensaje recibido', () => {
    const body = { ok: false, error: { code: 'INTERNAL_ERROR', message: 'El motor no respondió' } }
    expect(interpretResponse(502, body)).toMatchObject({
      kind: 'server-error',
      error: { message: 'El motor no respondió' },
    })
  })

  it('cuerpo desconocido o 200 malformado es error del servidor genérico', () => {
    expect(interpretResponse(500, null).kind).toBe('server-error')
    expect(interpretResponse(200, { ok: true }).kind).toBe('server-error')
  })
})

describe('parseFieldPath', () => {
  it('interpreta las rutas del contrato', () => {
    expect(parseFieldPath('baseNetwork')).toEqual({ kind: 'baseNetwork' })
    expect(parseFieldPath('growthPercent')).toEqual({ kind: 'growthPercent' })
    expect(parseFieldPath('requirements')).toEqual({ kind: 'requirements' })
    expect(parseFieldPath('requirements[3]')).toEqual({ kind: 'requirement', index: 3, column: null })
    expect(parseFieldPath('requirements[12].hosts')).toEqual({ kind: 'requirement', index: 12, column: 'hosts' })
    expect(parseFieldPath('requirements[0].growthPercent')).toEqual({
      kind: 'requirement',
      index: 0,
      column: 'growthPercent',
    })
    expect(parseFieldPath(undefined)).toBeNull()
    expect(parseFieldPath('otro')).toBeNull()
  })
})
