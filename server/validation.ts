import { DateTime, IANAZone } from 'luxon'
import { z } from 'zod'
import { ApiError } from './errors.js'

const text = (max: number) => z.string().trim().max(max)
const name = text(80).min(2)
const email = text(254).email().transform(value => value.toLowerCase())
export const id = z.coerce.number().int().min(1).max(Number.MAX_SAFE_INTEGER)
export const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(value => DateTime.fromISO(value, { zone: 'UTC' }).isValid)
const timeStart = z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/)
const timeEnd = z.string().regex(/^(?:(?:[01]\d|2[0-3]):[0-5]\d|24:00)$/)
const intervals = z.array(z.object({ start: timeStart, end: timeEnd })).max(8)
  .transform(value => value.sort((first, second) => first.start.localeCompare(second.start)))
  .refine(value => value.every((range, index) =>
    range.start < range.end && (index === 0 || value[index - 1].end <= range.start)),
  'Saat aralıkları sıralı ve çakışmasız olmalı.')

export const hours = z.object({
  1: intervals,
  2: intervals,
  3: intervals,
  4: intervals,
  5: intervals,
  6: intervals,
  7: intervals,
})

export const registerSchema = z.object({
  name,
  businessName: name,
  email,
  password: z.string().min(8, 'Parolan en az 8 karakter olmalı.').max(128),
})

export const loginSchema = z.object({
  email,
  password: z.string().min(1).max(128),
})

export const businessSchema = z.object({
  name,
  category: text(60),
  description: text(600),
  address: text(240),
  timezone: text(80).refine(value => IANAZone.isValidZone(value), 'Geçerli bir saat dilimi seç.'),
  slotStep: z.number().refine(value => [5, 10, 15, 20, 30, 60].includes(value)),
  advanceDays: z.number().int().min(1).max(180),
  minNotice: z.number().int().min(0).max(10080),
  autoConfirm: z.boolean(),
  bookingOpen: z.boolean(),
  emailNotifications: z.boolean(),
})

export const serviceSchema = z.object({
  name,
  description: text(320),
  duration: z.number().int().min(5).max(480),
  buffer: z.number().int().min(0).max(120),
  price: z.number().int().min(0).max(100_000_000).nullable(),
  active: z.boolean(),
  staffIds: z.array(z.number().int().positive()).max(100).transform(value => [...new Set(value)]),
})

export const staffSchema = z.object({
  name,
  role: text(60),
  color: z.number().int().min(0).max(5),
  hours: hours.nullable(),
  active: z.boolean(),
})

export const closureSchema = z.object({ date, reason: text(120) })
export const statusSchema = z.object({ status: z.enum(['confirmed', 'cancelled']) })

export const bookingSchema = z.object({
  requestKey: z.string().regex(/^[A-Za-z0-9_-]{43}$/).optional(),
  serviceId: z.number().int().positive(),
  staffId: z.number().int().positive().nullable(),
  startsAt: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER),
  customerName: name,
  customerPhone: text(30).refine(value =>
    /^\+?[\d\s().-]+$/.test(value) && /^\d{10,15}$/.test(value.replace(/\D/g, '')),
  'Telefon numarası 10–15 rakam içermeli.'),
  customerEmail: z.union([email, z.literal('')]),
  notes: text(500),
})

export const slotQuery = z.object({
  date,
  serviceId: id,
  staffId: id.optional(),
})

export const appointmentQuery = z.object({
  from: date.optional(),
  to: date.optional(),
  status: z.enum(['pending', 'confirmed', 'cancelled']).optional(),
  search: text(80).optional(),
  page: z.coerce.number().int().min(1).max(1000).default(1),
})

export function parse<T>(schema: z.ZodType<T>, input: unknown): T {
  const result = schema.safeParse(input)
  if (!result.success) {
    const message = result.error.issues[0]?.message
    const humanMessage = message && /[ıİğüşöç]/i.test(message)
    throw new ApiError(400, humanMessage ? message : 'Bilgileri kontrol edip tekrar dene.')
  }
  return result.data
}
