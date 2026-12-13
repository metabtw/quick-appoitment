import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { ArrowLeft, ArrowRight, CalendarDays, Check, ChevronRight, Copy, Search, X } from 'lucide-react'
import type { Appointment, AppointmentStatus, Slot } from '../../shared/contracts.js'
import { api, errorMessage, RequestError, useRemote } from './api'
import { bookingRequestKey, CustomerFields, emptyCustomer } from './booking-fields'
import { clock, formatDate, localDate, money, offsetLabel, shiftDate } from './format'
import { usePanel } from './panel-context'
import { Alert, Avatar, Button, copyText, Dialog, Empty, Field, IconButton, Loading, PageHeading, Status } from './ui'

const filters: Array<{ label: string; value: '' | AppointmentStatus }> = [
  { label: 'Tümü', value: '' },
  { label: 'Onay bekleyen', value: 'pending' },
  { label: 'Onaylandı', value: 'confirmed' },
  { label: 'İptal edildi', value: 'cancelled' },
]

export function AppointmentsPage() {
  const { workspace, openAppointment, revision } = usePanel()
  const { timezone } = workspace.business
  const [params, setParams] = useSearchParams()
  const status = filters.find(item => item.value === params.get('durum'))?.value ?? ''
  const date = params.get('tarih') ?? ''
  const [search, setSearch] = useState('')
  const [term, setTerm] = useState('')
  const [page, setPage] = useState(1)

  const query = new URLSearchParams({ page: String(page) })
  if (status) query.set('status', status)
  if (date) { query.set('from', date); query.set('to', date) }
  if (term.trim()) query.set('search', term.trim())
  const { data, loading, error } = useRemote<{ items: Appointment[]; total: number; pageSize: number }>(
    `/panel/appointments?${query}`, revision,
  )
  const pageCount = Math.max(1, Math.ceil((data?.total ?? 0) / (data?.pageSize ?? 25)))

  useEffect(() => {
    const delay = setTimeout(() => { setTerm(search); setPage(1) }, 240)
    return () => clearTimeout(delay)
  }, [search])
  useEffect(() => {
    if (data && page > pageCount) setPage(pageCount)
  }, [data, page, pageCount])

  function changeFilter(name: string, value: string) {
    const next = new URLSearchParams(params)
    if (value) next.set(name, value)
    else next.delete(name)
    setPage(1)
    setParams(next)
  }

  return <>
    <PageHeading title="Randevular" description="Talepleri incele, randevuları onayla ve takvimini yönet." />
    <section className="card appointments-card">
      <div className="appointments-toolbar">
        <div className="filter-tabs" aria-label="Randevu durumuna göre filtrele">
          {filters.map(item => <button type="button" key={item.value} aria-pressed={status === item.value}
            className={status === item.value ? 'active' : ''} onClick={() => changeFilter('durum', item.value)}>{item.label}</button>)}
        </div>
        <div className="appointment-inputs">
          <label className="search-field"><Search size={17} />
            <input aria-label="Randevu ara" placeholder="Randevu ara" value={search} maxLength={80} onChange={event => setSearch(event.target.value)} />
          </label>
          <div className="date-filter"><input type="date" aria-label="Tarihe göre filtrele" value={date} onChange={event => changeFilter('tarih', event.target.value)} />
            {date && <IconButton label="Tarih filtresini temizle" onClick={() => changeFilter('tarih', '')}><X size={15} /></IconButton>}</div>
        </div>
      </div>
      {loading ? <Loading /> : error ? <div className="placeholder-pad"><Alert message={error} /></div> : data?.items.length ?
        <div className="table-scroll"><table className="appointment-table">
          <thead><tr><th>Müşteri</th><th>Hizmet / Çalışan</th><th>Tarih ve saat</th><th>Durum</th><th><span className="sr-only">Detay</span></th></tr></thead>
          <tbody>{data.items.map(item => <tr key={item.id}>
            <td><button className="table-customer" type="button" onClick={() => openAppointment(item.id)}>
              <Avatar name={item.customerName} color={item.staffColor} /><span><strong>{item.customerName}</strong><small>{item.customerPhone}</small></span>
            </button></td>
            <td><strong>{item.serviceName}</strong><small>{item.staffName}</small></td>
            <td><strong>{formatDate(localDate(timezone, item.startsAt), { day: 'numeric', month: 'short', year: 'numeric' })}</strong>
              <small>{clock(item.startsAt, timezone)} – {clock(item.endsAt, timezone)}</small></td>
            <td><Status value={item.status} /></td>
            <td><IconButton label={`${item.customerName} randevusunu görüntüle`} onClick={() => openAppointment(item.id)}><ChevronRight size={18} /></IconButton></td>
          </tr>)}</tbody>
        </table></div> : <Empty icon={CalendarDays} title="Randevu bulunamadı"
          description={term || status || date ? 'Farklı bir filtreyle tekrar deneyebilirsin.' : 'Yeni randevular burada görünecek.'} />}
      {data && data.total > 0 && <footer className="table-footer">
        <span>{data.total} randevu</span>
        {pageCount > 1 && <div><IconButton label="Önceki sayfa" disabled={page === 1} onClick={() => setPage(value => value - 1)}><ArrowLeft size={17} /></IconButton>
          <span>{page} / {pageCount}</span>
          <IconButton label="Sonraki sayfa" disabled={page >= pageCount} onClick={() => setPage(value => value + 1)}><ArrowRight size={17} /></IconButton></div>}
      </footer>}
    </section>
  </>
}

export function AppointmentDetails({ id, onClose }: { id: number; onClose: () => void }) {
  const { workspace, revision, refresh, showToast } = usePanel()
  const { timezone } = workspace.business
  const { data, loading, error } = useRemote<Appointment>(`/panel/appointments/${id}`, revision)
  const [action, setAction] = useState<'cancelled' | 'confirmed' | null>(null)
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState('')
  const [updated, setUpdated] = useState<Appointment>()
  const item = updated ?? data

  async function update(status: 'cancelled' | 'confirmed') {
    setBusy(true)
    setFailure('')
    try {
      const result = await api<Appointment>(`/panel/appointments/${id}`, { method: 'PATCH', body: { status } })
      setUpdated(result)
      setAction(null)
      refresh()
      showToast(status === 'confirmed' ? 'Randevu onaylandı.' : 'Randevu iptal edildi.')
    } catch (error) {
      setFailure(errorMessage(error))
    } finally {
      setBusy(false)
    }
  }

  return <Dialog title="Randevu detayı" onClose={() => { if (!busy) onClose() }}>
    {loading && !item ? <Loading /> : !item ? <Alert message={error || 'Randevu bulunamadı.'} /> :
      <>
        <div className="detail-person">
          <Avatar name={item.customerName} color={item.staffColor} size="large" />
          <div><strong>{item.customerName}</strong><a href={`tel:${item.customerPhone.replace(/[^\d+]/g, '')}`}>{item.customerPhone}</a></div>
          <Status value={item.status} />
        </div>
        <dl className="detail-list">
          <div><dt>Hizmet</dt><dd>{item.serviceName}</dd></div>
          <div><dt>Çalışan</dt><dd>{item.staffName}</dd></div>
          <div><dt>Tarih</dt><dd>{formatDate(localDate(timezone, item.startsAt))}</dd></div>
          <div><dt>Saat</dt><dd>{clock(item.startsAt, timezone)} – {clock(item.endsAt, timezone)}</dd></div>
          {item.price !== null && <div><dt>Tutar</dt><dd>{money(item.price)}</dd></div>}
          {item.customerEmail && <div><dt>E-posta</dt><dd><a href={`mailto:${encodeURIComponent(item.customerEmail).replace('%40', '@')}`}>{item.customerEmail}</a></dd></div>}
          {item.notes && <div><dt>Not</dt><dd className="appointment-note">{item.notes}</dd></div>}
        </dl>
        {action === 'cancelled' && <p className="confirm-note">Randevu iptal edildiğinde saat tekrar müsait olacak.</p>}
        <Alert message={failure} />
        <div className="dialog-actions">
          {item.status === 'cancelled' ? <Button variant="secondary" onClick={onClose}>Kapat</Button> :
            action === 'cancelled' ? <>
              <Button variant="secondary" disabled={busy} onClick={() => setAction(null)}>Vazgeç</Button>
              <Button variant="danger" disabled={busy} onClick={() => update('cancelled')}>Randevuyu iptal et</Button>
            </> : <>
              <Button variant="secondary" disabled={busy} onClick={() => { setAction('cancelled'); setFailure('') }}>Randevuyu iptal et</Button>
              {item.status === 'pending' && item.startsAt > Date.now() &&
                <Button disabled={busy} onClick={() => update('confirmed')}><Check size={17} /> Onayla</Button>}
            </>}
        </div>
      </>}
  </Dialog>
}

export function NewAppointment({ onClose }: { onClose: () => void }) {
  const { workspace, refresh, showToast } = usePanel()
  const { business } = workspace
  const activeStaff = workspace.staff.filter(employee => employee.active)
  const services = workspace.services.filter(service => service.active && activeStaff.some(employee => service.staffIds.includes(employee.id)))
  const today = localDate(business.timezone)
  const [date, setDate] = useState(today)
  const [serviceId, setServiceId] = useState(services[0]?.id ?? 0)
  const [staffId, setStaffId] = useState<number | null>(null)
  const [startsAt, setStart] = useState(0)
  const [customer, setCustomer] = useState(emptyCustomer)
  const [revision, setRevision] = useState(0)
  const [issue, setIssue] = useState('')
  const [busy, setBusy] = useState(false)
  const requestKey = useRef<string | null>(null)
  const [token, setToken] = useState('')
  const service = services.find(item => item.id === serviceId)
  const team = activeStaff.filter(employee => service?.staffIds.includes(employee.id))
  const query = new URLSearchParams({ date, serviceId: String(serviceId) })
  if (staffId) query.set('staffId', String(staffId))
  const { data: times, error, loading } = useRemote<Slot[]>(!token && date && serviceId ? `/panel/slots?${query}` : null, revision)
  const timeLabels = times?.map(slot => clock(slot.startsAt, business.timezone)) ?? []

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!serviceId || !startsAt || busy) return
    setBusy(true)
    setIssue('')
    try {
      const result = await api<{ token: string }>('/panel/appointments', {
        method: 'POST', body: { requestKey: requestKey.current ??= bookingRequestKey(), ...customer, serviceId, staffId, startsAt },
      })
      setToken(result.token)
      refresh()
      showToast('Yeni randevu oluşturuldu.')
    } catch (failure) {
      if (failure instanceof RequestError && failure.code === 'slot_unavailable') {
        setStart(0)
        setRevision(value => value + 1)
      }
      setIssue(errorMessage(failure))
    } finally {
      setBusy(false)
    }
  }

  async function copyReceipt() {
    try {
      await copyText(`${workspace.publicOrigin ?? window.location.origin}/randevu/${token}`)
      showToast('Takip bağlantısı kopyalandı.')
    } catch {
      setIssue('Bağlantı kopyalanamadı.')
    }
  }

  return <Dialog title={token ? 'Randevu oluşturuldu' : 'Yeni randevu'} onClose={() => { if (!busy) onClose() }} wide>
    {token ? <>
      <p className="form-note">Müşterinin randevusunu görebilmesi için takip bağlantısını paylaşabilirsin.</p>
      <Alert message={issue} />
      <div className="dialog-actions"><Button variant="secondary" onClick={onClose}>Kapat</Button>
        <Button onClick={copyReceipt}><Copy size={17} /> Takip bağlantısını kopyala</Button></div>
    </> : services.length ? <form className="form-stack" onSubmit={submit}>
      <div className="fields-grid">
        <Field label="Hizmet"><select value={serviceId} required onChange={event => {
          setServiceId(Number(event.target.value)); setStaffId(null); setStart(0)
        }}>{services.map(item => <option key={item.id} value={item.id}>{item.name} · {item.duration} dk</option>)}</select></Field>
        <Field label="Çalışan"><select value={staffId ?? ''} onChange={event => { setStaffId(Number(event.target.value) || null); setStart(0) }}>
          <option value="">İlk müsait çalışan</option>{team.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select></Field>
        <Field label="Tarih"><input type="date" min={today} max={shiftDate(today, business.advanceDays - 1)} value={date} required
          onChange={event => { setDate(event.target.value); setStart(0) }} /></Field>
        <Field label="Müsait saat"><select value={startsAt || ''} required disabled={loading || !times?.length}
          onChange={event => setStart(Number(event.target.value))}>
          <option value="">{loading ? 'Yükleniyor…' : times?.length ? 'Saat seç' : 'Müsait saat yok'}</option>
          {times?.map((slot, index) => <option key={slot.startsAt} value={slot.startsAt}>
            {timeLabels[index]}{timeLabels.indexOf(timeLabels[index]) !== timeLabels.lastIndexOf(timeLabels[index]) ? ` ${offsetLabel(slot.startsAt, business.timezone)}` : ''}
          </option>)}
        </select></Field>
      </div>
      <CustomerFields customer={customer} onChange={setCustomer} />
      <Alert message={issue || error} />
      <div className="dialog-actions"><Button variant="secondary" onClick={onClose} disabled={busy}>Vazgeç</Button>
        <Button type="submit" disabled={busy || !startsAt}><Check size={17} /> Randevuyu oluştur</Button></div>
    </form> : <Empty icon={CalendarDays} title="Önce hizmetlerini hazırla"
      description="Randevu oluşturmak için en az bir aktif hizmete çalışan atamalısın."
      action={<Link to="/panel/hizmetler" className="button button-primary" onClick={onClose}>Hizmetlere git <ArrowRight size={17} /></Link>} />}
  </Dialog>
}
