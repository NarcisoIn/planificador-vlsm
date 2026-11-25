/*
 * Esquemas zod.
 *
 * - planRequestSchema: espejo exacto de contracts/plan-request.schema.json.
 * - planSuccessSchema / planErrorSchema: espejo de contracts/plan-response.schema.json.
 * - planFormSchema: lo que captura el formulario (texto) y su conversión a la solicitud.
 *
 * Las reglas semánticas (alineación de la base, prefijo <= /30, bloques que no caben)
 * las valida el motor; aquí solo se adelanta lo que el esquema JSON expresa, más la
 * unicidad de nombres para avisar antes de enviar.
 */
import { z } from 'zod'
import { CIDR_PATTERN, IPV4_PATTERN } from './ipv4'

export const LIMITS = {
  maxRequirements: 256,
  maxNameLength: 64,
  maxGrowthPercent: 300,
} as const

/* ---------- Solicitud (espejo del contrato) ---------- */

const growthPercent = z.number().int().min(0).max(LIMITS.maxGrowthPercent)

export const requirementSchema = z.strictObject({
  name: z.string().min(1).max(LIMITS.maxNameLength),
  hosts: z.number().int().min(1),
  growthPercent: growthPercent.optional(),
})

export const planRequestSchema = z.strictObject({
  baseNetwork: z.string().regex(CIDR_PATTERN),
  growthPercent: growthPercent.optional(),
  requirements: z.array(requirementSchema).min(1).max(LIMITS.maxRequirements),
})

export type PlanRequest = z.infer<typeof planRequestSchema>
export type Requirement = z.infer<typeof requirementSchema>

/* ---------- Respuesta (espejo del contrato) ---------- */

const ipv4 = z.string().regex(IPV4_PATTERN)
const cidr = z.string().regex(CIDR_PATTERN)
const count = z.number().int().min(0)
const percent = z.number().min(0).max(100)

export const subnetSchema = z.strictObject({
  name: z.string().min(1).max(LIMITS.maxNameLength),
  requestedHosts: z.number().int().min(1),
  plannedHosts: z.number().int().min(1),
  cidr,
  prefix: z.number().int().min(0).max(30),
  mask: ipv4,
  wildcard: ipv4,
  network: ipv4,
  firstHost: ipv4,
  lastHost: ipv4,
  broadcast: ipv4,
  usableAddresses: z.number().int().min(2),
  spareAddresses: count,
})

export const planSuccessSchema = z.strictObject({
  ok: z.literal(true),
  engineVersion: z.string(),
  base: z.strictObject({ cidr, totalAddresses: z.number().int().min(4) }),
  subnets: z.array(subnetSchema).min(1),
  free: z.array(cidr),
  summary: z.strictObject({
    totalAddresses: count,
    allocatedAddresses: count,
    freeAddresses: count,
    baseUsagePercent: percent,
    blockEfficiencyPercent: percent,
  }),
})

export const ERROR_CODES = [
  'INVALID_INPUT',
  'INVALID_BASE',
  'DUPLICATE_NAME',
  'HOSTS_TOO_LARGE',
  'DOES_NOT_FIT',
  'INTERNAL_ERROR',
] as const

export const planErrorSchema = z.strictObject({
  code: z.enum(ERROR_CODES),
  message: z.string().min(1),
  field: z.string().optional(),
})

export const planFailureSchema = z.strictObject({
  ok: z.literal(false),
  error: planErrorSchema,
})

/* ---------- Formulario ---------- */

/** Normalización de nombres del contrato: recortar, colapsar espacios y minúsculas. */
export function normalizeName(name: string): string {
  return name.trim().replace(/\s+/g, ' ').toLowerCase()
}

const DIGITS = /^\d+$/

/** Entero escrito como texto. Vacío = no capturado (se permite solo si `optional`). */
function integerText(label: string, min: number, max: number | null, optional: boolean) {
  return z
    .string()
    .trim()
    .superRefine((text, ctx) => {
      if (text === '') {
        if (!optional) ctx.addIssue({ code: 'custom', message: `${label} es obligatorio` })
        return
      }
      if (!DIGITS.test(text)) {
        ctx.addIssue({ code: 'custom', message: `${label} debe ser un número entero` })
        return
      }
      const value = Number(text)
      if (!Number.isSafeInteger(value)) {
        ctx.addIssue({ code: 'custom', message: `${label} es demasiado grande` })
      } else if (value < min) {
        ctx.addIssue({ code: 'custom', message: `${label} debe ser al menos ${min}` })
      } else if (max !== null && value > max) {
        ctx.addIssue({ code: 'custom', message: `${label} debe estar entre ${min} y ${max}` })
      }
    })
    .transform((text) => (text === '' ? undefined : Number(text)))
}

export const requirementFormSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, 'El nombre es obligatorio')
    .max(LIMITS.maxNameLength, `Máximo ${LIMITS.maxNameLength} caracteres`),
  hosts: integerText('Hosts', 1, null, false),
  growthPercent: integerText('La holgura', 0, LIMITS.maxGrowthPercent, true),
})

export const planFormSchema = z
  .object({
    baseNetwork: z
      .string()
      .trim()
      .min(1, 'La red base es obligatoria')
      .regex(CIDR_PATTERN, 'Usa notación CIDR válida, por ejemplo 192.168.0.0/24'),
    growthPercent: integerText('La holgura global', 0, LIMITS.maxGrowthPercent, true),
    requirements: z
      .array(requirementFormSchema)
      .min(1, 'Agrega al menos un requerimiento')
      .max(LIMITS.maxRequirements, `Máximo ${LIMITS.maxRequirements} requerimientos`),
  })
  .superRefine((form, ctx) => {
    // Unicidad normalizada: se marca el segundo nombre repetido, como hace el motor.
    const seen = new Set<string>()
    form.requirements.forEach((req, index) => {
      const key = normalizeName(req.name)
      if (key === '') return
      if (seen.has(key)) {
        ctx.addIssue({
          code: 'custom',
          path: ['requirements', index, 'name'],
          message: `El nombre "${req.name.trim()}" está repetido`,
        })
      }
      seen.add(key)
    })
  })

/** Valores tal como los edita el formulario (texto). */
export type PlanFormValues = z.input<typeof planFormSchema>
/** Valores ya validados y convertidos. */
export type PlanFormOutput = z.output<typeof planFormSchema>

/** Construye la solicitud del contrato a partir del formulario validado. */
export function toPlanRequest(form: PlanFormOutput): PlanRequest {
  const request: PlanRequest = {
    baseNetwork: form.baseNetwork,
    requirements: form.requirements.map((req) => {
      const out: Requirement = { name: req.name, hosts: req.hosts as number }
      if (req.growthPercent !== undefined) out.growthPercent = req.growthPercent
      return out
    }),
  }
  if (form.growthPercent !== undefined) request.growthPercent = form.growthPercent
  return planRequestSchema.parse(request)
}

/** Convierte una solicitud (por ejemplo, un caso de examples/) en valores del formulario. */
export function toFormValues(request: PlanRequest): PlanFormValues {
  return {
    baseNetwork: request.baseNetwork,
    growthPercent: request.growthPercent === undefined ? '' : String(request.growthPercent),
    requirements: request.requirements.map((req) => ({
      name: req.name,
      hosts: String(req.hosts),
      growthPercent: req.growthPercent === undefined ? '' : String(req.growthPercent),
    })),
  }
}

export function emptyRequirement(): PlanFormValues['requirements'][number] {
  return { name: '', hosts: '', growthPercent: '' }
}

export function emptyFormValues(): PlanFormValues {
  return { baseNetwork: '', growthPercent: '0', requirements: [emptyRequirement()] }
}
