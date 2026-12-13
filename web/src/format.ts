import type { Business, WeekHours } from '../../shared/contracts.js'

export function initials(name: string) {
  return name.trim().split(/\s+/).slice(0, 2).map(part => part.charAt(0)).join('').toLocaleUpperCase('tr')
}

export function clock(value: number, timezone: string) {
  return new Intl.DateTimeFormat('tr-TR', { timeZone: timezone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(value)
}

export function offsetLabel(value: number, timezone: string) {
  return new Intl.DateTimeFormat('tr-TR', { timeZone: timezone, timeZoneName: 'shortOffset' })
    .formatToParts(value).find(part => part.type === 'timeZoneName')?.value ?? ''
}

export function localDate(timezone: string, value = Date.now()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(value)
  return ['year', 'month', 'day'].map(type => parts.find(part => part.type === type)?.value).join('-')
}

export function shiftDate(date: string, count: number) {
  const shifted = new Date(`${date}T12:00:00Z`)
  shifted.setUTCDate(shifted.getUTCDate() + count)
  return shifted.toISOString().slice(0, 10)
}

export function formatDate(date: string, parts: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'long', weekday: 'long' }) {
  return new Intl.DateTimeFormat('tr-TR', { ...parts, timeZone: 'UTC' }).format(new Date(`${date}T12:00:00Z`))
}

export function money(cents: number) {
  return new Intl.NumberFormat('tr-TR', {
    style: 'currency', currency: 'TRY', maximumFractionDigits: cents % 100 === 0 ? 0 : 2,
    minimumFractionDigits: cents % 100 === 0 ? 0 : 2,
  }).format(cents / 100)
}

export function bookingLink(business: Business, origin?: string | null) {
  return `${origin ?? window.location.origin}/r/${business.slug}`
}

export const weekdays = ['Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi', 'Pazar']

export function copyHours(hours: WeekHours): WeekHours {
  return Object.fromEntries(weekdays.map((_, index) => {
    const day = index + 1
    return [day, (hours[day] ?? []).map(range => ({ ...range }))]
  }))
}
