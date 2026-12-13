import assert from 'node:assert/strict'
import { test } from 'node:test'
import { DateTime } from 'luxon'
import type { Business, Service, Staff } from '../shared/contracts.js'
import { generateSlots } from '../server/scheduling.js'

const business: Business = {
  id: 1, name: 'Deneme', category: '', description: '', address: '', slug: 'deneme',
  timezone: 'Europe/Istanbul', hours: { 1: [{ start: '09:00', end: '12:00' }, { start: '13:00', end: '17:00' }] },
  slotStep: 15, advanceDays: 7, minNotice: 15, autoConfirm: true, bookingOpen: true, emailNotifications: false,
}
const service: Service = {
  id: 1, name: 'Kesim', description: '', duration: 45, buffer: 15, price: 0, active: true, staffIds: [1],
}
const employee: Staff = {
  id: 1, name: 'Deniz', role: '', color: 0, active: true,
  hours: { 1: [{ start: '09:30', end: '11:30' }, { start: '12:30', end: '15:00' }] },
}
const date = '2026-12-14'
const at = (time: string) => DateTime.fromISO(`${date}T${time}`, { zone: business.timezone }).toMillis()
const base = { business, service, staff: [employee], date, busy: [], closed: false, now: at('09:25') }

test('slots respect both working schedules, breaks, service buffers, and lead time', () => {
  const slots = generateSlots(base)
  assert.deepEqual(slots.map(slot => slot.startsAt), [
    '09:45', '10:00', '10:15', '10:30', '13:00', '13:15', '13:30', '13:45', '14:00',
  ].map(at))
  assert.equal(slots[0].endsAt, at('10:30'))
})

test('a reserved buffer blocks the employee without blocking another worker', () => {
  const slots = generateSlots({
    ...base,
    service: { ...service, staffIds: [1, 2] },
    staff: [employee, { ...employee, id: 2 }],
    busy: [{ staffId: 1, startsAt: at('09:45'), busyUntil: at('10:45') }],
  })
  assert.deepEqual(slots.find(slot => slot.startsAt === at('10:30'))?.staffIds, [2])
  assert.deepEqual(slots.find(slot => slot.startsAt === at('13:00'))?.staffIds, [1, 2])
  assert.equal(generateSlots({ ...base, closed: true }).length, 0)
  assert.equal(generateSlots({ ...base, service: { ...service, active: false } }).length, 0)
  assert.equal(generateSlots({ ...base, business: { ...business, advanceDays: 1 }, date: '2026-12-21' }).length, 0)
})

test('repeated local times stay inside their actual fall-back working ranges', () => {
  const day = '2026-10-25'
  const zone = 'Europe/Berlin'
  const slots = generateSlots({
    ...base, date: day, now: DateTime.fromISO(day, { zone }).toMillis(),
    business: { ...business, timezone: zone, hours: { 7: [{ start: '02:15', end: '02:45' }] } },
    service: { ...service, duration: 15, buffer: 0 },
    staff: [{ ...employee, hours: null }],
  })

  assert.deepEqual(slots.map(slot => DateTime.fromMillis(slot.startsAt, { zone }).toFormat('HH:mm ZZ')), [
    '02:15 +02:00', '02:30 +02:00', '02:15 +01:00', '02:30 +01:00',
  ])
})

test('spring-forward days skip nonexistent hours and use elapsed service duration', () => {
  const day = '2027-03-28'
  const zone = 'Europe/Berlin'
  const slots = generateSlots({
    ...base, date: day, now: DateTime.fromISO(day, { zone }).toMillis(),
    business: { ...business, timezone: zone, slotStep: 30, hours: { 7: [{ start: '01:30', end: '03:30' }] } },
    service: { ...service, duration: 30, buffer: 0 },
    staff: [{ ...employee, hours: null }],
  })
  assert.deepEqual(slots.map(slot => DateTime.fromMillis(slot.startsAt, { zone }).toFormat('HH:mm')), ['01:30', '03:00'])
  assert.equal(DateTime.fromMillis(slots[0].endsAt, { zone }).toFormat('HH:mm'), '03:00')
})
