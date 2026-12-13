import { DateTime } from 'luxon'
import type { Business, Service, Slot, Staff, TimeRange } from '../shared/contracts.js'

const minute = 60_000

export interface BusyPeriod {
  staffId: number
  startsAt: number
  busyUntil: number
}

export function dateWindow(timezone: string, advanceDays: number, now: number) {
  const today = DateTime.fromMillis(now, { zone: timezone }).startOf('day')
  return {
    today: today.toISODate()!,
    lastDate: today.plus({ days: advanceDays - 1 }).toISODate()!,
  }
}

export function dayBounds(date: string, timezone: string) {
  const day = DateTime.fromISO(date, { zone: timezone }).startOf('day')
  return { start: day.toMillis(), end: day.plus({ days: 1 }).startOf('day').toMillis() }
}

function asMinutes(time: string) {
  const [hour, minute] = time.split(':').map(Number)
  return hour * 60 + minute
}

function offsetSegments(date: string, timezone: string) {
  const { start, end } = dayBounds(date, timezone)
  const offsetAt = (instant: number) => DateTime.fromMillis(instant, { zone: timezone }).offset
  const openingOffset = offsetAt(start)
  const closingOffset = offsetAt(end - 1)
  if (openingOffset === closingOffset) return [{ start, end, offset: openingOffset }]

  // Divide a daylight-saving day where its UTC offset changes, so repeated or skipped wall times keep the correct hours.
  let before = start
  let after = end
  while (after - before > 1) {
    const middle = Math.floor((before + after) / 2)
    if (offsetAt(middle) === openingOffset) before = middle
    else after = middle
  }
  return [{ start, end: after, offset: openingOffset }, { start: after, end, offset: closingOffset }]
}

function rangesFor(hours: TimeRange[], date: string, segments: ReturnType<typeof offsetSegments>) {
  const midnight = DateTime.fromISO(date, { zone: 'utc' }).toMillis()
  const ranges = segments.flatMap(segment => hours.map(range => ({
    start: Math.max(segment.start, midnight + (asMinutes(range.start) - segment.offset) * minute),
    end: Math.min(segment.end, midnight + (asMinutes(range.end) - segment.offset) * minute),
  }))).filter(range => range.start < range.end).sort((first, second) => first.start - second.start)

  const merged: typeof ranges = []
  for (const range of ranges) {
    const previous = merged.at(-1)
    if (previous && previous.end >= range.start) previous.end = Math.max(previous.end, range.end)
    else merged.push(range)
  }
  return merged
}

export function generateSlots(input: {
  business: Business
  service: Service
  staff: Staff[]
  date: string
  busy: BusyPeriod[]
  closed: boolean
  now: number
  ignoreNotice?: boolean
}): Slot[] {
  const { business, service, staff, date, busy, closed, now, ignoreNotice } = input
  const { today, lastDate } = dateWindow(business.timezone, business.advanceDays, now)
  if (closed || !service.active || date < today || date > lastDate) return []

  const day = DateTime.fromISO(date, { zone: business.timezone }).startOf('day')
  const segments = offsetSegments(date, business.timezone)
  const businessRanges = rangesFor(business.hours[day.weekday] ?? [], date, segments)
  const leadTime = now + (ignoreNotice ? 0 : business.minNotice * minute)
  const duration = service.duration * minute
  const occupied = duration + service.buffer * minute
  const interval = business.slotStep * minute
  const byStart = new Map<number, Slot>()

  for (const employee of staff) {
    if (!employee.active || !service.staffIds.includes(employee.id)) continue
    const employeeRanges = employee.hours ? rangesFor(employee.hours[day.weekday] ?? [], date, segments) : businessRanges
    const periods = busy.filter(period => period.staffId === employee.id)

    for (const shop of businessRanges) {
      for (const shift of employeeRanges) {
        const start = Math.max(shop.start, shift.start, leadTime)
        const first = shop.start + Math.ceil((start - shop.start) / interval) * interval
        const last = Math.min(shop.end, shift.end)
        for (let startsAt = first; startsAt + occupied <= last; startsAt += interval) {
          if (periods.some(period => startsAt < period.busyUntil && startsAt + occupied > period.startsAt)) continue
          const existing = byStart.get(startsAt)
          if (!existing) byStart.set(startsAt, { startsAt, endsAt: startsAt + duration, staffIds: [employee.id] })
          else if (!existing.staffIds.includes(employee.id)) existing.staffIds.push(employee.id)
        }
      }
    }
  }

  return [...byStart.values()].sort((first, second) => first.startsAt - second.startsAt)
}
