import { useState } from 'react'
import type { FormEvent } from 'react'
import { CalendarOff, Clock3, Plus, Save, Trash2, X } from 'lucide-react'
import type { TimeRange, WeekHours } from '../../shared/contracts.js'
import { api, errorMessage } from './api'
import { copyHours, formatDate, localDate, weekdays } from './format'
import { usePanel } from './panel-context'
import { Alert, Button, Dialog, Field, IconButton, PageHeading } from './ui'

export function HoursEditor({ value, onChange }: { value: WeekHours; onChange: (value: WeekHours) => void }) {
  function setDay(day: number, ranges: TimeRange[]) {
    onChange({ ...value, [day]: ranges })
  }

  function editRange(day: number, index: number, field: keyof TimeRange, time: string) {
    setDay(day, value[day].map((range, position) => index === position ? { ...range, [field]: time } : range))
  }

  function addRange(day: number) {
    const ranges = value[day]
    const last = ranges.at(-1)?.end ?? '09:00'
    const [hour, minute] = last.split(':').map(Number)
    const endMinute = Math.min(1440, hour * 60 + minute + 60)
    const end = `${String(Math.floor(endMinute / 60)).padStart(2, '0')}:${String(endMinute % 60).padStart(2, '0')}`
    setDay(day, [...ranges, { start: last, end }])
  }

  return <div className="hours-list">
    {weekdays.map((name, index) => {
      const day = index + 1
      const ranges = value[day] ?? []
      return <div className="hours-day" key={name}>
        <label className="hours-day-label"><input type="checkbox" checked={ranges.length > 0}
          onChange={event => setDay(day, event.target.checked ? [{ start: '09:00', end: '18:00' }] : [])} />{name}</label>
        {!ranges.length ? <span className="closed-day">Kapalı</span> : <div className="hours-day-inputs">
          {ranges.map((range, index) => <div className="range" key={index}>
            <input type="time" aria-label={`${name} ${index + 1}. açılış saati`} required value={range.start}
              onChange={event => editRange(day, index, 'start', event.target.value)} />
            <span>–</span>
            <input type="time" aria-label={`${name} ${index + 1}. kapanış saati`} required value={range.end === '24:00' ? '00:00' : range.end}
              onChange={event => editRange(day, index, 'end', event.target.value === '00:00' ? '24:00' : event.target.value)} />
            {ranges.length > 1 && <IconButton label={`${name} ${index + 1}. aralığı kaldır`} onClick={() => setDay(day, ranges.filter((_, position) => position !== index))}><X size={17} /></IconButton>}
          </div>)}
          {ranges.length < 8 && Boolean(ranges.at(-1)?.end) && ranges.at(-1)?.end !== '24:00' &&
            <button className="link-button add-range" type="button" onClick={() => addRange(day)}><Plus size={15} /> Aralık ekle</button>}
        </div>}
      </div>
    })}
  </div>
}

export function HoursPage() {
  const { workspace, refresh, showToast } = usePanel()
  const { business, closures } = workspace
  const [hours, setHours] = useState(() => copyHours(business.hours))
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [closureDialog, setClosureDialog] = useState(false)
  const [deleting, setDeleting] = useState<number | null>(null)
  const [closureError, setClosureError] = useState('')
  const [closureBusy, setClosureBusy] = useState(false)

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      await api('/panel/hours', { method: 'PUT', body: hours })
      refresh()
      showToast('Çalışma saatleri kaydedildi.')
    } catch (failure) {
      setError(errorMessage(failure))
    } finally {
      setBusy(false)
    }
  }

  async function addClosure(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = Object.fromEntries(new FormData(event.currentTarget))
    setClosureBusy(true)
    setClosureError('')
    try {
      await api('/panel/closures', { method: 'POST', body: form })
      setClosureDialog(false)
      refresh()
      showToast('Kapalı gün eklendi.')
    } catch (failure) {
      setClosureError(errorMessage(failure))
    } finally {
      setClosureBusy(false)
    }
  }

  async function removeClosure(id: number) {
    setDeleting(id)
    setClosureError('')
    try {
      await api(`/panel/closures/${id}`, { method: 'DELETE' })
      refresh()
      showToast('Kapalı gün kaldırıldı.')
    } catch (failure) {
      setClosureError(errorMessage(failure))
    } finally {
      setDeleting(null)
    }
  }

  return <>
    <PageHeading title="Çalışma saatleri" description="Randevu alınabilecek gün ve saatleri belirle." />
    <div className="settings-grid">
      <form className="card editor-card" onSubmit={save}>
        <header className="editor-heading"><span className="tile-icon mint"><Clock3 size={20} /></span>
          <div><h2>Haftalık saatler</h2><p>Mola vermek için aynı güne birden fazla aralık ekle.</p></div></header>
        <HoursEditor value={hours} onChange={setHours} />
        <Alert message={error} />
        <div className="editor-footer"><Button type="submit" disabled={busy}><Save size={17} /> Saatleri kaydet</Button></div>
      </form>
      <section className="card editor-card">
        <header className="editor-heading"><span className="tile-icon peach"><CalendarOff size={20} /></span>
          <div><h2>Kapalı günler</h2><p>İzin veya tatil günlerinde yeni randevu alma.</p></div></header>
        {!closures.length ? <p className="muted no-closures">Henüz kapalı gün eklenmedi.</p> :
          <ul className="closure-list">{closures.map(item => <li key={item.id}>
            <span><strong>{formatDate(item.date, { day: 'numeric', month: 'long', year: 'numeric' })}</strong>{item.reason && <small>{item.reason}</small>}</span>
            <IconButton label={`${item.date} kapalı gününü kaldır`} disabled={deleting !== null} onClick={() => removeClosure(item.id)}><Trash2 size={17} /></IconButton>
          </li>)}</ul>}
        {!closureDialog && <Alert message={closureError} />}
        <div className="editor-footer"><Button variant="secondary" onClick={() => { setClosureDialog(true); setClosureError('') }}><Plus size={17} /> Kapalı gün ekle</Button></div>
      </section>
    </div>
    {closureDialog && <Dialog title="Kapalı gün ekle" description="Seçilen gün için yeni randevulara saat gösterilmez. Mevcut randevuları panelden yönetebilirsin."
      onClose={() => { if (!closureBusy) setClosureDialog(false) }}>
      <form className="form-stack" onSubmit={addClosure}>
        <Field label="Tarih"><input name="date" type="date" min={localDate(business.timezone)} required /></Field>
        <Field label="Neden (isteğe bağlı)"><input name="reason" maxLength={120} placeholder="Örneğin resmî tatil" /></Field>
        <Alert message={closureError} />
        <div className="dialog-actions"><Button variant="secondary" disabled={closureBusy} onClick={() => setClosureDialog(false)}>Vazgeç</Button>
          <Button type="submit" disabled={closureBusy}>Kapalı günü kaydet</Button></div>
      </form>
    </Dialog>}
  </>
}
