import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto'
import type { DatabaseSync } from 'node:sqlite'
import { promisify } from 'node:util'
import type { Account, Business, Closure, Service, Staff, WeekHours } from '../shared/contracts.js'
import { one, rows, transaction } from './db.js'
import { ApiError } from './errors.js'

const deriveKey = promisify(scrypt)
const dayMs = 86_400_000
export const demoLifetime = 7 * dayMs
export const defaultHours: WeekHours = {
  1: [{ start: '09:00', end: '18:00' }],
  2: [{ start: '09:00', end: '18:00' }],
  3: [{ start: '09:00', end: '18:00' }],
  4: [{ start: '09:00', end: '18:00' }],
  5: [{ start: '09:00', end: '18:00' }],
  6: [],
  7: [],
}

type BusinessRow = Omit<Business, 'hours' | 'autoConfirm' | 'bookingOpen' | 'emailNotifications'> & {
  hours: string
  autoConfirm: number
  bookingOpen: number
  emailNotifications: number
  ownerId: number
}

type AccountRow = Omit<Account, 'demo'> & { demo: number; passwordHash: string | null }
type ServiceRow = Omit<Service, 'staffIds' | 'active'> & { active: number }
type StaffRow = Omit<Staff, 'hours' | 'active'> & { hours: string | null; active: number }

function businessFrom(row: BusinessRow): Business {
  const { ownerId: _ownerId, hours, autoConfirm, bookingOpen, emailNotifications, ...profile } = row
  return {
    ...profile,
    hours: JSON.parse(hours),
    autoConfirm: Boolean(autoConfirm),
    bookingOpen: Boolean(bookingOpen),
    emailNotifications: Boolean(emailNotifications),
  }
}

function accountFrom(row: AccountRow): Account {
  return { id: row.id, name: row.name, email: row.email, demo: Boolean(row.demo) }
}

export function tokenSecret() {
  return randomBytes(32).toString('base64url')
}

export function tokenHash(token: string) {
  return createHash('sha256').update(token).digest('hex')
}

export async function passwordHash(password: string) {
  const salt = randomBytes(16).toString('hex')
  const key = (await deriveKey(password, salt, 64)) as Buffer
  return `${salt}:${key.toString('hex')}`
}

export async function loginAccount(db: DatabaseSync, email: string, password: string) {
  const row = one<AccountRow>(db, 'SELECT * FROM accounts WHERE email = ?', email)
  const [salt, expected] = row?.passwordHash?.split(':') ?? ['0'.repeat(32), '0'.repeat(128)]
  const actual = (await deriveKey(password, salt, 64)) as Buffer
  const matches = timingSafeEqual(actual, Buffer.from(expected, 'hex'))
  if (!matches || !row?.passwordHash) throw new ApiError(401, 'E-posta veya parola hatalı.')
  return accountFrom(row)
}

function makeSlug(name: string) {
  return name.toLowerCase().replaceAll('ı', 'i').normalize('NFKD').replace(/\p{Diacritic}/gu, '')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 45).replace(/-$/, '') || 'isletme'
}

export function createWorkspace(db: DatabaseSync, input: {
  name: string
  email: string | null
  passwordHash: string | null
  businessName: string
  demo?: boolean
}) {
  return transaction(db, () => {
    if (input.email && one(db, 'SELECT id FROM accounts WHERE email = ?', input.email)) {
      throw new ApiError(409, 'Bu e-postayla daha önce hesap açılmış.')
    }

    const account = { id: 0, name: input.name, email: input.email, demo: Boolean(input.demo) }
    account.id = Number(db.prepare(
      'INSERT INTO accounts (name, email, passwordHash, demo, createdAt) VALUES (?, ?, ?, ?, ?)',
    ).run(account.name, account.email, input.passwordHash, Number(account.demo), Date.now()).lastInsertRowid)
    const base = makeSlug(input.businessName)
    let slug = base
    while (account.demo || one(db, 'SELECT id FROM businesses WHERE slug = ?', slug)) {
      slug = `${base}-${randomBytes(3).toString('hex')}`
      if (!one(db, 'SELECT id FROM businesses WHERE slug = ?', slug)) break
    }

    const businessId = Number(db.prepare(
      'INSERT INTO businesses (ownerId, slug, name, hours) VALUES (?, ?, ?, ?)',
    ).run(account.id, slug, input.businessName, JSON.stringify(defaultHours)).lastInsertRowid)
    db.prepare('INSERT INTO staff (businessId, name, role) VALUES (?, ?, ?)').run(businessId, account.name, 'İşletme sahibi')
    return { account, businessId }
  })
}

export function createSession(db: DatabaseSync, account: Account) {
  const token = tokenSecret()
  const age = account.demo ? demoLifetime : 30 * dayMs
  db.prepare('INSERT INTO sessions (tokenHash, accountId, expiresAt) VALUES (?, ?, ?)')
    .run(tokenHash(token), account.id, Date.now() + age)
  return { token, age }
}

export function readSession(db: DatabaseSync, token?: string) {
  if (!token || !/^[A-Za-z0-9_-]{43}$/.test(token)) return null
  const row = one<AccountRow>(db, `
    SELECT a.* FROM sessions s JOIN accounts a ON a.id = s.accountId
    WHERE s.tokenHash = ? AND s.expiresAt > ?
  `, tokenHash(token), Date.now())
  return row ? accountFrom(row) : null
}

export function revokeSession(db: DatabaseSync, token?: string) {
  if (token) db.prepare('DELETE FROM sessions WHERE tokenHash = ?').run(tokenHash(token))
}

export function purgeExpiredSessions(db: DatabaseSync, now = Date.now()) {
  transaction(db, () => {
    db.prepare('DELETE FROM sessions WHERE expiresAt <= ?').run(now)
    db.prepare('DELETE FROM accounts WHERE demo = 1 AND createdAt <= ?').run(now - demoLifetime)
  })
}

export function businessForOwner(db: DatabaseSync, ownerId: number) {
  const row = one<BusinessRow>(db, 'SELECT * FROM businesses WHERE ownerId = ?', ownerId)
  if (!row) throw new ApiError(404, 'İşletme bulunamadı.')
  return businessFrom(row)
}

export function publicBusinessBySlug(db: DatabaseSync, slug: string) {
  const row = one<BusinessRow & { demo: number }>(db, `
    SELECT b.*, a.demo FROM businesses b JOIN accounts a ON a.id = b.ownerId WHERE b.slug = ?
  `, slug)
  if (!row) throw new ApiError(404, 'Randevu sayfası bulunamadı.')
  const { demo, ...business } = row
  return { business: businessFrom(business), demo: Boolean(demo) }
}

export function updateBusiness(db: DatabaseSync, id: number, input: Omit<Business, 'id' | 'hours' | 'slug'>) {
  db.prepare(`
    UPDATE businesses SET name = ?, category = ?, description = ?, address = ?,
      timezone = ?, slotStep = ?, advanceDays = ?, minNotice = ?, autoConfirm = ?, bookingOpen = ?,
      emailNotifications = ? WHERE id = ?
  `).run(input.name, input.category, input.description, input.address, input.timezone,
    input.slotStep, input.advanceDays, input.minNotice, Number(input.autoConfirm),
    Number(input.bookingOpen), Number(input.emailNotifications), id)
}

export function updateHours(db: DatabaseSync, businessId: number, hours: WeekHours) {
  db.prepare('UPDATE businesses SET hours = ? WHERE id = ?').run(JSON.stringify(hours), businessId)
}

export function getServices(db: DatabaseSync, businessId: number): Service[] {
  const services = rows<ServiceRow>(db, `
    SELECT id, name, description, duration, buffer, price, active FROM services WHERE businessId = ? ORDER BY id
  `, businessId)
  const links = rows<{ serviceId: number; staffId: number }>(db, `
    SELECT ss.serviceId, ss.staffId FROM staff_services ss JOIN services s ON s.id = ss.serviceId
    WHERE s.businessId = ? ORDER BY ss.staffId
  `, businessId)
  return services.map(service => ({
    ...service,
    active: Boolean(service.active),
    staffIds: links.filter(link => link.serviceId === service.id).map(link => link.staffId),
  }))
}

export function getStaff(db: DatabaseSync, businessId: number): Staff[] {
  const list = rows<StaffRow>(db, 'SELECT id, name, role, color, hours, active FROM staff WHERE businessId = ? ORDER BY id', businessId)
  return list.map(employee => ({
    ...employee,
    active: Boolean(employee.active),
    hours: employee.hours ? JSON.parse(employee.hours) : null,
  }))
}

export function saveService(db: DatabaseSync, businessId: number, input: Omit<Service, 'id'>, serviceId?: number) {
  return transaction(db, () => {
    const staffIds = new Set(getStaff(db, businessId).map(employee => employee.id))
    if (!input.staffIds.every(id => staffIds.has(id))) throw new ApiError(400, 'Seçilen çalışan bulunamadı.')
    const values = [input.name, input.description, input.duration, input.buffer, input.price, Number(input.active)] as const
    let idToSave = serviceId
    if (idToSave) {
      const result = db.prepare(`
        UPDATE services SET name = ?, description = ?, duration = ?, buffer = ?, price = ?, active = ?
        WHERE id = ? AND businessId = ?
      `).run(...values, idToSave, businessId)
      if (!result.changes) throw new ApiError(404, 'Hizmet bulunamadı.')
      db.prepare('DELETE FROM staff_services WHERE serviceId = ?').run(idToSave)
    } else {
      idToSave = Number(db.prepare(`
        INSERT INTO services (name, description, duration, buffer, price, active, businessId)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `).run(...values, businessId).lastInsertRowid)
    }

    const link = db.prepare('INSERT INTO staff_services (serviceId, staffId) VALUES (?, ?)')
    for (const staffId of input.staffIds) link.run(idToSave, staffId)
    return idToSave
  })
}

export function saveStaff(db: DatabaseSync, businessId: number, input: Omit<Staff, 'id'>, staffId?: number) {
  const values = [input.name, input.role, input.color, input.hours ? JSON.stringify(input.hours) : null, Number(input.active)] as const
  if (staffId) {
    const result = db.prepare(`
      UPDATE staff SET name = ?, role = ?, color = ?, hours = ?, active = ? WHERE id = ? AND businessId = ?
    `).run(...values, staffId, businessId)
    if (!result.changes) throw new ApiError(404, 'Ekip üyesi bulunamadı.')
    return staffId
  }
  return Number(db.prepare(`
    INSERT INTO staff (name, role, color, hours, active, businessId) VALUES (?, ?, ?, ?, ?, ?)
  `).run(...values, businessId).lastInsertRowid)
}

export function getClosures(db: DatabaseSync, businessId: number) {
  return rows<Closure>(db, 'SELECT id, date, reason FROM closures WHERE businessId = ? ORDER BY date', businessId)
}

export function addClosure(db: DatabaseSync, businessId: number, date: string, reason: string) {
  const result = db.prepare('INSERT OR IGNORE INTO closures (businessId, date, reason) VALUES (?, ?, ?)').run(businessId, date, reason)
  if (!result.changes) throw new ApiError(409, 'Bu tarih zaten kapalı olarak işaretlendi.')
}

export function removeClosure(db: DatabaseSync, businessId: number, closureId: number) {
  const result = db.prepare('DELETE FROM closures WHERE businessId = ? AND id = ?').run(businessId, closureId)
  if (!result.changes) throw new ApiError(404, 'Kapalı tarih bulunamadı.')
}

export function businessById(db: DatabaseSync, id: number) {
  const row = one<BusinessRow>(db, 'SELECT * FROM businesses WHERE id = ?', id)
  if (!row) throw new ApiError(404, 'İşletme bulunamadı.')
  return businessFrom(row)
}
