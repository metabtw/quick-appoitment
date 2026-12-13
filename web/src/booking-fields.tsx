import { CalendarX2, ChevronLeft, ChevronRight, Clock3 } from 'lucide-react'
import type { BookingInput, Slot } from '../../shared/contracts.js'
import { Alert, Empty, Field, IconButton, Loading } from './ui'
import { clock, formatDate, offsetLabel, shiftDate } from './format'

export type Customer = Pick<BookingInput, 'customerName' | 'customerPhone' | 'customerEmail' | 'notes'>

export function bookingRequestKey() {
  const bytes = crypto.getRandomValues(new Uint8Array(32))
  return btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '')
}

export const emptyCustomer: Customer = {
  customerName: '', customerPhone: '', customerEmail: '', notes: '',
}

export function CustomerFields({ customer, onChange }: { customer: Customer; onChange: (next: Customer) => void }) {
  return <div className="fields-grid">
    <Field label="Ad ve soyad">
      <input required autoComplete="name" minLength={2} maxLength={80} placeholder="Adın ve soyadın" value={customer.customerName}
        onChange={event => onChange({ ...customer, customerName: event.target.value })} />
    </Field>
    <Field label="Telefon">
      <input type="tel" autoComplete="tel" required minLength={10} maxLength={30} placeholder="05__ ___ __ __" value={customer.customerPhone}
        onChange={event => onChange({ ...customer, customerPhone: event.target.value })} />
    </Field>
    <div className="span-two"><Field label="E-posta (isteğe bağlı)">
      <input type="email" autoComplete="email" maxLength={254} placeholder="ornek@eposta.com" value={customer.customerEmail}
        onChange={event => onChange({ ...customer, customerEmail: event.target.value })} />
    </Field></div>
    <div className="span-two"><Field label="Randevu notu (isteğe bağlı)">
      <textarea rows={3} maxLength={500} placeholder="İşletmenin bilmesini istediğin bir detay var mı?" value={customer.notes}
        onChange={event => onChange({ ...customer, notes: event.target.value })} />
    </Field></div>
  </div>
}

export function DayPicker({ today, lastDate, date, onChange }: {
  today: string
  lastDate: string
  date: string
  onChange: (date: string) => void
}) {
  const dayOffset = Math.round((Date.parse(date) - Date.parse(today)) / 86_400_000)
  const start = shiftDate(today, Math.floor(Math.max(0, dayOffset) / 7) * 7)
  const days = Array.from({ length: 7 }, (_, index) => shiftDate(start, index)).filter(day => day <= lastDate)
  const nextStart = shiftDate(start, 7)

  return <div className="day-picker">
    <div className="day-picker-header">
      <strong>{formatDate(date, { month: 'long', year: 'numeric' })}</strong>
      <div className="day-picker-controls">
        <IconButton label="Önceki hafta" disabled={start === today} onClick={() => onChange(shiftDate(start, -7))}><ChevronLeft size={18} /></IconButton>
        <IconButton label="Sonraki hafta" disabled={nextStart > lastDate} onClick={() => onChange(nextStart)}><ChevronRight size={18} /></IconButton>
      </div>
    </div>
    <div className="day-picker-days">
      {days.map(day => <button key={day} type="button" className={`day-chip${date === day ? ' selected' : ''}`}
        aria-pressed={date === day} aria-label={formatDate(day)} onClick={() => onChange(day)}>
        <span>{day === today ? 'Bugün' : formatDate(day, { weekday: 'short' })}</span>
        <strong>{Number(day.slice(-2))}</strong>
      </button>)}
    </div>
  </div>
}

export function TimeOptions({ slots, selected, onChange, timezone, loading, error }: {
  slots?: Slot[]
  selected: number | null
  onChange: (start: number) => void
  timezone: string
  loading: boolean
  error?: string
}) {
  if (loading) return <Loading label="Müsait saatler aranıyor…" />
  if (error) return <Alert message={error} />
  if (!slots) return null
  if (!slots.length) return <Empty icon={CalendarX2} title="Bu gün için müsait saat yok" description="Başka bir tarih veya çalışan seçebilirsin." />
  const times = slots.map(slot => clock(slot.startsAt, timezone))
  return <section className="time-options" aria-label="Müsait saatler">
    <div className="time-options-heading"><Clock3 size={17} /><strong>Müsait saatler</strong></div>
    <div className="time-grid">
      {slots.map((slot, index) => {
        const duplicate = times.indexOf(times[index]) !== times.lastIndexOf(times[index])
        return <button key={slot.startsAt} className={`time-chip${selected === slot.startsAt ? ' selected' : ''}`}
          type="button" aria-pressed={selected === slot.startsAt} onClick={() => onChange(slot.startsAt)}>
          {times[index]}{duplicate && <small>{offsetLabel(slot.startsAt, timezone)}</small>}
        </button>
      })}
    </div>
  </section>
}
