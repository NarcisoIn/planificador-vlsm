/*
 * Tipos de la respuesta, inferidos del esquema zod que refleja
 * contracts/plan-response.schema.json.
 */
import type { z } from 'zod'
import type { planErrorSchema, planSuccessSchema, subnetSchema } from './schema'

export type Subnet = z.infer<typeof subnetSchema>
export type PlanSuccess = z.infer<typeof planSuccessSchema>
export type PlanError = z.infer<typeof planErrorSchema>
export type ErrorCode = PlanError['code']
