import type { DatabaseSync, SQLInputValue } from 'node:sqlite'
import { DateTime } from 'luxon'
import type {
  Appointment, AppointmentStatus, BookingInput, Business, Dashboard, Notification,
  NotificationKind, PublicBusiness, Receipt,
} from '../shared/contracts.js'
import { one, rows, transaction } from './db.js'
import { ApiError } from './errors.js'
import { dateWindow, dayBounds, generateSlots } from './scheduling.js'
import type { BusyPeriod } from './scheduling.js'
import { businessById, getServices, getStaff, tokenHash, tokenSecret } from './workspace.js'

const appointmentFields = `id, serviceId, staffId, serviceName, staffName, staffColor, price,
  startsAt, endsAt, status, customerName, customerPhone, customerEmail, notes, createdAt`

export function customerCatalog(db: DatabaseSync, business: Business, demo: boolean, now = Date.now()): PublicBusiness {
  const staff = getStaff(db, business.id).filter(employee => employee.active)
  const activeStaffIds = new Set(staff.map(employee => employee.id))
  const services = getServices(db, business.id).filter(service => service.active).map(service => ({
    id: service.id,
    name: service.name,
    description: service.description,
    duration: service.duration,
    price: service.price,
    staffIds: service.staffIds.filter(id => activeStaffIds.has(id)),
  })).filter(service => service.staffIds.length > 0)

  const bookableStaffIds = new Set(services.flatMap(service => service.staffIds))
  return {
    name: business.name,
    slug: business.slug,
    category: business.category,
    description: business.description,
    address: business.address,
    timezone: business.timezone,
    autoConfirm: business.autoConfirm,
    bookingOpen: business.bookingOpen,
    demo,
    ...dateWindow(business.timezone, business.advanceDays, now),
    services,
    staff: staff.filter(employee => bookableStaffIds.has(employee.id)).map(({ id, name, role, color }) => ({ id, name, role, color })),
  }
}

export function availability(db: DatabaseSync, business: Business, input: {
  serviceId: number
  staffId?: number | null
  date: string
  internal?: boolean
  now?: number
}) {
  const { serviceId, staffId, date, internal = false, now = Date.now() } = input
  if (!internal && !business.bookingOpen) return []
  const { today, lastDate } = dateWindow(business.timezone, business.advanceDays, now)
  if (date < today || date > lastDate) return []
  const service = getServices(db, business.id).find(item => item.id === serviceId && item.active)
  if (!service) return []
  const team = getStaff(db, business.id).filter(employee => !staffId || employee.id === staffId)
  const closed = Boolean(one(db, 'SELECT id FROM closures WHERE businessId = ? AND date = ?', business.id, date))
  const bounds = dayBounds(date, business.timezone)
  const busy = rows<BusyPeriod>(db, `
    SELECT staffId, startsAt, busyUntil FROM appointments
    WHERE businessId = ? AND status IN ('pending', 'confirmed') AND startsAt < ? AND busyUntil > ?
  `, business.id, bounds.end, bounds.start)

  return generateSlots({ business, service, staff: team, date, busy, closed, now, ignoreNotice: internal })
}

function addNotification(
  db: DatabaseSync, businessId: number, appointmentId: number, kind: NotificationKind, now: number,
  emailRecipient: string | null = null,
) {
  const created = db.prepare(`
    INSERT INTO notifications (businessId, appointmentId, kind, createdAt)
    VALUES (?, ?, ?, ?)
  `).run(businessId, appointmentId, kind, now)
  if (kind === 'confirmed' && emailRecipient) {
    db.prepare('INSERT INTO email_jobs (notificationId, recipient, retryAt) VALUES (?, ?, ?)')
      .run(created.lastInsertRowid, emailRecipient, now)
  }
}

function appointmentById(db: DatabaseSync, businessId: number, appointmentId: number) {
  const appointment = one<Appointment>(db, `
    SELECT ${appointmentFields} FROM appointments WHERE businessId = ? AND id = ?
  `, businessId, appointmentId)
  if (!appointment) throw new ApiError(404, 'Randevu bulunamadı.')
  return appointment
}

function makeReceipt(appointment: Appointment, business: Business, now: number): Receipt {
  return {
    businessName: business.name,
    businessSlug: business.slug,
    address: business.address,
    timezone: business.timezone,
    serviceName: appointment.serviceName,
    staffName: appointment.staffName,
    startsAt: appointment.startsAt,
    endsAt: appointment.endsAt,
    price: appointment.price,
    status: appointment.status,
    canCancel: appointment.status !== 'cancelled' && appointment.startsAt > now,
  }
}

export function book(db: DatabaseSync, businessId: number, input: BookingInput, options: {
  internal?: boolean
  emailRecipient?: string | null
  now?: number
} = {}) {
  const secret = input.requestKey ?? tokenSecret()
  return transaction(db, () => {
    const { internal = false, emailRecipient = null, now = Date.now() } = options
    const business = businessById(db, businessId)
    if (input.requestKey) {
      const existing = one<Appointment & { businessId: number }>(db, `
        SELECT ${appointmentFields}, businessId FROM appointments WHERE tokenHash = ?
      `, tokenHash(secret))
      if (existing?.businessId === businessId) {
        return { token: secret, receipt: makeReceipt(existing, business, now) }
      }
      if (existing) throw new ApiError(409, 'Bu randevu isteği başka bir işleme ait.')
    }
    if (!internal && !business.bookingOpen) throw new ApiError(409, 'İşletme şu anda randevu almıyor.', 'booking_closed')

    const date = DateTime.fromMillis(input.startsAt, { zone: business.timezone }).toISODate()
    const slots = date ? availability(db, business, { ...input, date, internal, now }) : []
    const slot = slots.find(item => item.startsAt === input.startsAt)
    if (!slot) throw new ApiError(409, 'Bu saat artık müsait değil. Başka bir saat seç.', 'slot_unavailable')
    const staffId = slot.staffIds[0]
    const employee = getStaff(db, businessId).find(item => item.id === staffId)!
    const service = getServices(db, businessId).find(item => item.id === input.serviceId)!
    const status: AppointmentStatus = internal || business.autoConfirm ? 'confirmed' : 'pending'
    const result = db.prepare(`
      INSERT INTO appointments (businessId, serviceId, staffId, tokenHash, serviceName, staffName, staffColor,
        price, startsAt, endsAt, busyUntil, status, customerName, customerPhone, customerEmail, notes, createdAt)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(businessId, service.id, employee.id, tokenHash(secret), service.name, employee.name, employee.color,
      service.price, slot.startsAt, slot.endsAt, slot.endsAt + service.buffer * 60_000, status,
      input.customerName, input.customerPhone, input.customerEmail, input.notes, now)
    const appointment = appointmentById(db, businessId, Number(result.lastInsertRowid))
    addNotification(db, businessId, appointment.id, status === 'confirmed' ? 'confirmed' : 'requested', now,
      business.emailNotifications ? emailRecipient : null)
    return { token: secret, receipt: makeReceipt(appointment, business, now) }
  })
}

export function setAppointmentStatus(
  db: DatabaseSync, businessId: number, appointmentId: number, status: 'confirmed' | 'cancelled',
  emailRecipient: string | null, now = Date.now(),
) {
  return transaction(db, () => {
    const appointment = appointmentById(db, businessId, appointmentId)
    if (appointment.status === status) return appointment
    if (appointment.status === 'cancelled' || (status === 'confirmed' && appointment.startsAt <= now)) {
      throw new ApiError(409, 'Randevunun durumu artık değiştirilemiyor.')
    }
    db.prepare('UPDATE appointments SET status = ? WHERE id = ?').run(status, appointmentId)
    const business = businessById(db, businessId)
    addNotification(db, businessId, appointmentId, status, now, business.emailNotifications ? emailRecipient : null)
    return { ...appointment, status }
  })
}

function appointmentByToken(db: DatabaseSync, token: string) {
  const appointment = /^[A-Za-z0-9_-]{43}$/.test(token) ? one<Appointment & { businessId: number }>(db, `
    SELECT ${appointmentFields}, businessId FROM appointments WHERE tokenHash = ?
  `, tokenHash(token)) : undefined
  if (!appointment) throw new ApiError(404, 'Randevu bağlantısı bulunamadı.')
  return appointment
}

export function getReceipt(db: DatabaseSync, token: string, now = Date.now()) {
  const appointment = appointmentByToken(db, token)
  return makeReceipt(appointment, businessById(db, appointment.businessId), now)
}

export function cancelByToken(db: DatabaseSync, token: string, now = Date.now()) {
  return transaction(db, () => {
    const appointment = appointmentByToken(db, token)
    const business = businessById(db, appointment.businessId)
    if (appointment.status === 'cancelled') return makeReceipt(appointment, business, now)
    if (appointment.startsAt <= now) throw new ApiError(409, 'Randevu saati geçtiği için iptal edilemiyor.')
    db.prepare("UPDATE appointments SET status = 'cancelled' WHERE id = ?").run(appointment.id)
    addNotification(db, business.id, appointment.id, 'cancelled', now)
    return makeReceipt({ ...appointment, status: 'cancelled' }, business, now)
  })
}

export function dashboard(db: DatabaseSync, business: Business, now = Date.now()): Dashboard {
  const localDay = DateTime.fromMillis(now, { zone: business.timezone }).startOf('day')
  const dayTwo = localDay.plus({ days: 1 })
  const start = localDay.toMillis()
  const tomorrowStart = dayTwo.startOf('day').toMillis()
  const end = localDay.plus({ days: 2 }).startOf('day').toMillis()
  const appointments = rows<Appointment>(db, `
    SELECT ${appointmentFields} FROM appointments
    WHERE businessId = ? AND startsAt >= ? AND startsAt < ? ORDER BY startsAt, id
  `, business.id, start, end)
  const daily = appointments.filter(item => item.startsAt < tomorrowStart)
  const total = (sql: string, ...values: SQLInputValue[]) => one<{ count: number }>(db, sql, ...values)!.count

  return {
    today: localDay.toISODate()!,
    tomorrow: dayTwo.toISODate()!,
    daily,
    nextDay: appointments.filter(item => item.startsAt >= tomorrowStart),
    todayCount: daily.filter(item => item.status !== 'cancelled').length,
    confirmedToday: daily.filter(item => item.status === 'confirmed').length,
    pendingCount: total("SELECT COUNT(*) count FROM appointments WHERE businessId = ? AND status = 'pending' AND startsAt > ?", business.id, now),
    pendingPreview: rows<Appointment>(db, `
      SELECT ${appointmentFields} FROM appointments WHERE businessId = ? AND status = 'pending' AND startsAt > ?
      ORDER BY startsAt, id LIMIT 2
    `, business.id, now),
    weekCount: total(`SELECT COUNT(*) count FROM appointments WHERE businessId = ? AND status <> 'cancelled'
      AND startsAt >= ? AND startsAt < ?`, business.id, start, localDay.plus({ days: 7 }).toMillis()),
  }
}

export function listAppointments(db: DatabaseSync, business: Business, filters: {
  from?: string
  to?: string
  status?: AppointmentStatus
  search?: string
  page: number
}) {
  const conditions = ['businessId = ?']
  const args: SQLInputValue[] = [business.id]
  if (filters.from && filters.to && filters.from > filters.to) throw new ApiError(400, 'Başlangıç tarihi bitişten sonra olamaz.')
  if (filters.from) {
    conditions.push('startsAt >= ?')
    args.push(dayBounds(filters.from, business.timezone).start)
  }
  if (filters.to) {
    conditions.push('startsAt < ?')
    args.push(dayBounds(filters.to, business.timezone).end)
  }
  if (filters.status) {
    conditions.push('status = ?')
    args.push(filters.status)
  }
  const pageSize = 25
  const where = conditions.join(' AND ')
  const order = 'ORDER BY startsAt DESC, id DESC'
  if (filters.search) {
    const phrase = filters.search.toLocaleLowerCase('tr')
    const filtered = rows<Appointment>(db, `SELECT ${appointmentFields} FROM appointments WHERE ${where} ${order}`, ...args)
      .filter(item => [item.customerName, item.customerPhone, item.serviceName, item.staffName]
        .some(value => value.toLocaleLowerCase('tr').includes(phrase)))
    return {
      items: filtered.slice((filters.page - 1) * pageSize, filters.page * pageSize),
      total: filtered.length,
      pageSize,
    }
  }
  return {
    items: rows<Appointment>(db, `SELECT ${appointmentFields} FROM appointments WHERE ${where} ${order} LIMIT ? OFFSET ?`,
      ...args, pageSize, (filters.page - 1) * pageSize),
    total: one<{ count: number }>(db, `SELECT COUNT(*) count FROM appointments WHERE ${where}`, ...args)!.count,
    pageSize,
  }
}

export function notifications(db: DatabaseSync, businessId: number) {
  return {
    items: rows<Notification>(db, `
      SELECT n.id, n.appointmentId, n.kind, n.createdAt, n.readAt, a.customerName, a.serviceName, a.startsAt
      FROM notifications n JOIN appointments a ON n.appointmentId = a.id
      WHERE n.businessId = ? ORDER BY n.createdAt DESC, n.id DESC LIMIT 40
    `, businessId),
    unread: one<{ count: number }>(db, `
      SELECT COUNT(*) count FROM notifications WHERE businessId = ? AND readAt IS NULL
    `, businessId)!.count,
  }
}

export function readNotifications(db: DatabaseSync, businessId: number, notificationId?: number) {
  if (notificationId) {
    db.prepare('UPDATE notifications SET readAt = ? WHERE businessId = ? AND id = ? AND readAt IS NULL')
      .run(Date.now(), businessId, notificationId)
  } else {
    db.prepare('UPDATE notifications SET readAt = ? WHERE businessId = ? AND readAt IS NULL').run(Date.now(), businessId)
  }
}

export { appointmentById }
