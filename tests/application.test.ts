import assert from 'node:assert/strict'
import { once } from 'node:events'
import { test } from 'node:test'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { randomBytes } from 'node:crypto'
import { DateTime } from 'luxon'
import type { SendMailOptions } from 'nodemailer'
import type { Appointment, BookingInput, Business, Notification, PublicBusiness, Receipt, Slot, Workspace } from '../shared/contracts.js'
import { createApplication } from '../server/app.js'
import { one, openDatabase } from '../server/db.js'
import { deliverNextEmail } from '../server/mail.js'
import { purgeExpiredSessions } from '../server/workspace.js'

const ownerEmail = 'sahip@example.test'
const zone = 'Europe/Istanbul'
const password = 'uzun-deneme-parolasi'

async function fixture() {
  const db = openDatabase(':memory:')
  const app = createApplication(db, { demo: true, allowsEmail: email => email === ownerEmail })
  const server = app.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const address = server.address()
  assert(address && typeof address === 'object')
  const origin = `http://127.0.0.1:${address.port}`

  async function call<T>(path: string, config: {
    method?: string; body?: unknown; cookie?: string; status?: number; origin?: string;
  } = {}) {
    const headers = new Headers()
    if (config.body !== undefined) headers.set('Content-Type', 'application/json')
    if (config.cookie) headers.set('Cookie', config.cookie)
    if (config.origin) headers.set('Origin', config.origin)
    const response = await fetch(`${origin}/api${path}`, {
      method: config.method,
      headers,
      body: config.body === undefined ? undefined : JSON.stringify(config.body),
    })
    const text = await response.text()
    if (config.status) assert.equal(response.status, config.status, `${config.method ?? 'GET'} ${path}\n${text}`)
    return { response, data: text ? JSON.parse(text) as T : undefined as T, cookie: response.headers.get('set-cookie')?.split(';')[0] }
  }

  async function close() {
    await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()))
    db.close()
  }

  async function register(email: string, businessName: string) {
    const cookie = (await call('/auth/register', {
      method: 'POST', status: 201, body: { name: 'Deniz Aydın', businessName, email, password },
    })).cookie
    assert(cookie)
    return cookie
  }

  return { db, call, close, register }
}

test('account sessions isolate workspace data and preserve the booking address after a name change', async t => {
  const { close, call, register } = await fixture()
  t.after(close)
  const cookie = await register('SAHIP@example.test', 'Çağrı İşletmesi')
  const otherCookie = await register('baska@example.test', 'Çağrı İşletmesi')
  const { data: workspace } = await call<Workspace>('/panel/workspace', { cookie, status: 200 })
  const { data: other } = await call<Workspace>('/panel/workspace', { cookie: otherCookie, status: 200 })
  assert.equal(workspace.business.slug, 'cagri-isletmesi')
  assert.notEqual(workspace.business.slug, other.business.slug)
  assert.equal(workspace.account.email, ownerEmail)
  assert(!JSON.stringify(workspace).includes('passwordHash'))
  await call('/panel/workspace', { status: 401 })
  await call(`/panel/staff/${workspace.staff[0].id}`, {
    method: 'PUT', cookie: otherCookie, status: 404,
    body: { name: 'Başka çalışan', role: '', color: 1, hours: null, active: true },
  })
  await call('/panel/services', {
    method: 'POST', cookie: otherCookie, status: 400,
    body: { name: 'Deneme', description: '', duration: 30, buffer: 0, price: null, active: true, staffIds: [workspace.staff[0].id] },
  })
  await call('/panel/business', {
    method: 'PUT', cookie, status: 403, origin: 'https://other.example.test', body: { ...workspace.business, name: 'Yeni İşletme' },
  })
  await call('/panel/business', {
    method: 'PUT', cookie, status: 204, body: { ...workspace.business, name: 'Yeni İşletme' },
  })
  const { data: publicPage } = await call<PublicBusiness>('/public/cagri-isletmesi', { status: 200 })
  assert.equal(publicPage.name, 'Yeni İşletme')
  await call('/auth/logout', { method: 'POST', cookie, status: 204, body: {} })
  await call('/panel/workspace', { cookie, status: 401 })
  const { response, cookie: newCookie } = await call('/auth/login', {
    method: 'POST', status: 200, body: { email: 'SAHIP@example.test', password },
  })
  assert.match(response.headers.get('set-cookie') ?? '', /HttpOnly; SameSite=Lax/)
  assert.notEqual(cookie, newCookie)
})

test('a manual request holds its slot, confirmation queues email, and cancellation restores the slot', async t => {
  const { close, call, register, db } = await fixture()
  t.after(close)
  const cookie = await register(ownerEmail, 'Randevu Atölyesi')
  const { data: workspace } = await call<Workspace>('/panel/workspace', { cookie, status: 200 })
  const { business, staff } = workspace
  const day = DateTime.now().setZone(zone).plus({ days: 1 }).startOf('day')
  const date = day.toISODate()!
  const workingHours = Object.fromEntries(Array.from({ length: 7 }, (_, index) => [index + 1, [
    { start: '09:00', end: '12:00' }, { start: '13:00', end: '17:00' },
  ]]))
  const { data: newPerson } = await call<{ id: number }>('/panel/staff', { method: 'POST', cookie, status: 201, body: {
    name: 'Elif Kaya', role: 'Stilist', color: 1, active: true,
    hours: { ...workingHours, [day.weekday]: [{ start: '10:00', end: '12:00' }, { start: '13:00', end: '15:00' }] },
  } })
  await call('/panel/hours', { method: 'PUT', cookie, status: 400, body: {
    ...workingHours, [day.weekday]: [{ start: '09:00', end: '11:00' }, { start: '10:00', end: '12:00' }],
  } })
  await call('/panel/hours', { method: 'PUT', cookie, status: 204, body: workingHours })
  await call('/panel/business', { method: 'PUT', cookie, status: 204, body: { ...business, autoConfirm: false, emailNotifications: true } })
  const { data: service } = await call<{ id: number }>('/panel/services', { method: 'POST', cookie, status: 201, body: {
    name: 'Saç kesimi', description: '', duration: 45, buffer: 15, price: 50000, active: true, staffIds: [newPerson.id],
  } })
  const url = `/public/${business.slug}`
  const { data: publicPage } = await call<PublicBusiness>(url, { status: 200 })
  assert.deepEqual(publicPage.services[0].staffIds, [newPerson.id])
  assert(!('emailNotifications' in publicPage))
  const path = `${url}/slots?serviceId=${service.id}&date=${date}`
  const { data: differentStaff } = await call<Slot[]>(`${path}&staffId=${staff[0].id}`, { status: 200 })
  assert.deepEqual(differentStaff, [])
  const { data: times } = await call<Slot[]>(path, { status: 200 })
  const startsAt = day.set({ hour: 10 }).toMillis()
  assert.equal(times[0].startsAt, startsAt)
  assert(!times.some(slot => DateTime.fromMillis(slot.startsAt, { zone }).hour === 12))

  const input: BookingInput = {
    serviceId: service.id, staffId: newPerson.id, startsAt,
    customerName: 'Duru Akın', customerPhone: '+90 555 010 00 00', customerEmail: '', notes: 'Kısa kesim',
  }
  const attempts = await Promise.all([input, { ...input, customerName: 'Ayşe Kaya' }].map(body =>
    call<{ token: string; receipt: Receipt }>(`${url}/appointments`, { method: 'POST', body })))
  assert.deepEqual(attempts.map(item => item.response.status).sort(), [201, 409])
  const outcome = attempts.find(item => item.response.status === 201)!.data
  assert.equal(outcome.receipt.status, 'pending')
  assert.equal(outcome.receipt.staffName, 'Elif Kaya')
  assert(!('customerPhone' in outcome.receipt))
  assert.equal(one<{ n: number }>(db, 'SELECT COUNT(*) n FROM email_jobs')?.n, 0)
  const { data: reserved } = await call<Slot[]>(path)
  assert.equal(reserved[0].startsAt, day.set({ hour: 11 }).toMillis())

  const { data: list } = await call<{ items: Appointment[] }>(`/panel/appointments?status=pending&from=${date}&to=${date}`, { cookie })
  assert.equal(list.items.length, 1)
  const appointmentId = list.items[0].id
  const bookingPath = `/panel/appointments/${appointmentId}`
  const other = await register('farkli@example.test', 'Farklı Atölye')
  await call(bookingPath, { cookie: other, status: 404 })
  for (let index = 0; index < 2; index++) {
    await call(bookingPath, { method: 'PATCH', body: { status: 'confirmed' }, cookie, status: 200 })
  }
  const receiptPath = `/receipts/${outcome.token}`
  assert.equal((await call<Receipt>(receiptPath, { status: 200 })).data.status, 'confirmed')
  const { data: inbox } = await call<{ items: Notification[]; unread: number }>('/panel/notifications', { cookie })
  assert.deepEqual(inbox.items.map(item => item.kind), ['confirmed', 'requested'])
  assert.equal(inbox.unread, 2)
  await call('/panel/notifications/read', { method: 'POST', cookie, status: 204, body: {} })
  assert.equal((await call<{ unread: number }>('/panel/notifications', { cookie })).data.unread, 0)

  const messages: SendMailOptions[] = []
  const mail = { from: 'vakit@example.test', origin: 'https://vakit.example.test', allows: () => true }
  assert.equal(await deliverNextEmail(db, { ...mail, send: async () => { throw new Error('temporary failure') } }), true)
  assert.equal(await deliverNextEmail(db, { ...mail, send: async () => {} }), false)
  assert.equal(await deliverNextEmail(db, {
    ...mail, send: async message => { messages.push(message) },
  }, Date.now() + 70_000), true)
  assert.equal(messages.length, 1)
  assert.equal(messages[0].to, ownerEmail)
  assert.match(String(messages[0].subject), /Randevu onaylandı/)
  assert.match(String(messages[0].text), /vakit\.example\.test\/panel\/randevular/)
  assert(!String(messages[0].text).includes(input.customerPhone))

  assert.equal((await call<Receipt>(`${receiptPath}/cancel`, { method: 'POST', status: 200, body: {} })).data.status, 'cancelled')
  assert.equal((await call<Slot[]>(path)).data[0].startsAt, startsAt)
  const closure = await call('/panel/closures', { method: 'POST', status: 201, cookie, body: { date, reason: 'Tatil' } })
  assert.equal(closure.response.status, 201)
  assert.deepEqual((await call<Slot[]>(path)).data, [])
})

test('automatic booking retries do not reserve an additional available worker', async t => {
  const { close, call, register } = await fixture()
  t.after(close)
  const cookie = await register('otomatik@example.test', 'Otomatik')
  const { data: workspace } = await call<Workspace>('/panel/workspace', { cookie, status: 200 })
  const { data: second } = await call<{ id: number }>('/panel/staff', { method: 'POST', cookie, status: 201,
    body: { name: 'İkinci çalışan', role: '', hours: null, active: true, color: 1 },
  })
  const { data: service } = await call<{ id: number }>('/panel/services', { method: 'POST', cookie, status: 201,
    body: { name: 'Bakım', description: '', duration: 30, buffer: 0, price: null, active: true, staffIds: [workspace.staff[0].id, second.id] },
  })
  let weekday = DateTime.now().setZone(zone).plus({ days: 1 }).startOf('day')
  while (weekday.weekday > 5) weekday = weekday.plus({ days: 1 })
  const url = `/public/${workspace.business.slug}`
  const slotPath = `${url}/slots?date=${weekday.toISODate()}&serviceId=${service.id}`
  const { data: slots } = await call<Slot[]>(slotPath, { status: 200 })
  assert.equal(slots[0].staffIds.length, 2)
  const body = {
    requestKey: randomBytes(32).toString('base64url'),
    serviceId: service.id, staffId: null, startsAt: slots[0].startsAt,
    customerName: 'Merve Kaya', customerPhone: '05550100011', customerEmail: '', notes: '',
  }
  const requests = await Promise.all([1, 2].map(() =>
    call<{ token: string; receipt: Receipt }>(`${url}/appointments`, { method: 'POST', status: 201, body })))
  assert.equal(requests[0].data.receipt.status, 'confirmed')
  assert.equal(requests[0].data.token, requests[1].data.token)
  assert.equal((await call<Slot[]>(slotPath)).data[0].staffIds.length, 1)
  const { data: notifications } = await call<{ items: Notification[] }>('/panel/notifications', { cookie })
  assert.equal(notifications.items.length, 1)
  assert.equal(notifications.items[0].kind, 'confirmed')

  const { data: business } = await call<Workspace>('/panel/workspace', { cookie })
  await call('/panel/business', { method: 'PUT', body: { ...business.business, bookingOpen: false } as Business, cookie, status: 204 })
  await call(`${url}/appointments`, { method: 'POST', body: { ...body, requestKey: undefined }, status: 409 })
  assert.deepEqual((await call<Slot[]>(slotPath)).data, [])
})

test('each demo is isolated and expired demos can be deleted with their appointments', async t => {
  const { close, call, db } = await fixture()
  t.after(close)
  const create = () => call('/auth/demo', { method: 'POST', status: 201, body: {} })
  const first = await create()
  const second = await create()
  const getWorkspace = (cookie?: string) => call<Workspace>('/panel/workspace', { cookie, status: 200 })
  const [firstWorkspace, secondWorkspace] = await Promise.all([getWorkspace(first.cookie), getWorkspace(second.cookie)])
  assert.notEqual(firstWorkspace.data.business.slug, secondWorkspace.data.business.slug)
  const { data: dashboard } = await call<{ todayCount: number; pendingCount: number }>('/panel/dashboard', { cookie: first.cookie, status: 200 })
  assert.equal(dashboard.todayCount, 4)
  assert.equal(dashboard.pendingCount, 2)
  purgeExpiredSessions(db, Date.now() + 8 * 86_400_000)
  await call('/panel/workspace', { cookie: first.cookie, status: 401 })
  assert.equal(one<{ n: number }>(db, 'SELECT COUNT(*) n FROM appointments')?.n, 0)
})

test('workspace data survives closing and reopening the SQLite file', t => {
  const directory = mkdtempSync(join(tmpdir(), 'vakit-data-'))
  t.after(() => rmSync(directory, { recursive: true, force: true }))
  const path = join(directory, 'vakit.sqlite')
  const initial = openDatabase(path)
  initial.prepare("INSERT INTO accounts (name, demo, createdAt) VALUES ('Deniz', 0, ?)").run(Date.now())
  initial.close()

  const reopened = openDatabase(path)
  assert.equal(one<{ name: string }>(reopened, 'SELECT name FROM accounts')?.name, 'Deniz')
  reopened.close()
})
