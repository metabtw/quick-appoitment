import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import {
  ArrowLeft, ArrowRight, CalendarCheck, CalendarDays, CalendarX2, Check, ChevronRight, Clock3, Copy, Download,
  MapPin, Scissors, Users,
} from 'lucide-react'
import type { PublicBusiness, Receipt, Slot } from '../../shared/contracts.js'
import { api, errorMessage, RequestError, useRemote } from './api'
import { bookingRequestKey, CustomerFields, DayPicker, emptyCustomer, TimeOptions } from './booking-fields'
import { clock, formatDate, localDate, money } from './format'
import { Alert, Avatar, Button, copyText, Dialog, Empty, Loading, Logo, Status } from './ui'

const steps = ['Hizmet', 'Çalışan', 'Tarih ve saat', 'Bilgilerin']

function PublicHeader() {
  return <header className="public-header"><div className="public-header-inner"><Logo subtle /></div></header>
}

export function PublicBooking() {
  const { slug = '' } = useParams()
  const base = `/public/${encodeURIComponent(slug)}`
  const { data, error, loading } = useRemote<PublicBusiness>(base)
  useEffect(() => {
    if (data) document.title = `${data.name} · Randevu al`
  }, [data])
  return <div className="public-layout">
    <PublicHeader />
    {loading ? <main className="public-main"><Loading /></main> : data ?
      <BookingWizard key={data.slug} business={data} base={base} /> :
      <main className="public-main"><div className="card"><Empty icon={CalendarX2} title={error || 'Randevu sayfası bulunamadı.'} description="İşletmeden aldığın bağlantıyı kontrol et." /></div></main>}
  </div>
}

function BookingWizard({ business, base }: { business: PublicBusiness; base: string }) {
  const navigate = useNavigate()
  const [step, setStep] = useState(0)
  const [serviceId, setServiceId] = useState<number | null>(null)
  const [staffId, setStaffId] = useState<number | null>(null)
  const [date, setDate] = useState(business.today)
  const [start, setStart] = useState<number | null>(null)
  const [customer, setCustomer] = useState(emptyCustomer)
  const requestKey = useRef<string | null>(null)
  const [working, setWorking] = useState(false)
  const [issue, setIssue] = useState('')
  const [slotRevision, setSlotRevision] = useState(0)
  const service = business.services.find(item => item.id === serviceId)
  const staff = business.staff.filter(employee => service?.staffIds.includes(employee.id))
  const employee = staff.find(item => item.id === staffId)
  const query = new URLSearchParams({ serviceId: String(serviceId), date })
  if (staffId) query.set('staffId', String(staffId))
  const slots = useRemote<Slot[]>(step >= 2 && serviceId ? `${base}/slots?${query}` : null, slotRevision)
  const slot = slots.data?.find(item => item.startsAt === start)
  const stepHeading = ['Bir hizmet seç', 'Çalışanını seç', 'Tarih ve saat seç', 'İletişim bilgilerin'][step]
  const stepDetail = [
    'Randevu almak istediğin hizmeti seç.',
    'Uygun bir çalışanı seçebilir veya seçimi işletmeye bırakabilirsin.',
    'İşletmenin yerel saatine göre müsait bir başlangıç saati seç.',
    'İşletmenin randevun için sana ulaşabileceği bilgileri gir.',
  ][step]

  function move(next: number) {
    setIssue('')
    setStep(next)
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (step < 3 || !serviceId || !start || working) return
    setWorking(true)
    setIssue('')
    try {
      const result = await api<{ token: string }>(`${base}/appointments`, {
        method: 'POST', body: { requestKey: requestKey.current ??= bookingRequestKey(), serviceId, staffId, startsAt: start, ...customer },
      })
      navigate(`/randevu/${result.token}`)
    } catch (error) {
      setIssue(errorMessage(error))
      if (error instanceof RequestError && error.code === 'slot_unavailable') {
        setStart(null)
        setStep(2)
        setSlotRevision(value => value + 1)
      }
    } finally {
      setWorking(false)
    }
  }

  return <main className="public-main">
    <div className={`public-hero${business.demo ? ' public-hero-photo' : ''}`}>
      <div className="public-hero-copy">
        <Avatar name={business.name} size="large" />
        {business.category && <div className="business-category">{business.category}</div>}
        <h1>{business.name}</h1>
        {business.description && <p>{business.description}</p>}
        {business.address && <div className="public-address"><MapPin size={16} />{business.address}</div>}
      </div>
      {business.demo && <img className="studio-hero" src="/studio.webp" alt="Örnek salon iç mekânı" />}
    </div>
    {!business.bookingOpen || !business.services.length ? <div className="card">
      <Empty icon={CalendarX2} title={business.bookingOpen ? 'Aktif hizmet bulunmuyor' : 'Randevu alımı şu anda kapalı'}
        description="Daha sonra tekrar deneyebilirsin." />
    </div> : <div className="booking-layout">
      <section className="card wizard">
        <ol className="wizard-steps" aria-label="Randevu adımları">
          {steps.map((label, index) => <li key={label} className={index <= step ? 'reached' : ''}>
            <button type="button" disabled={index >= step || working} aria-current={index === step ? 'step' : undefined}
              onClick={() => move(index)}><span>{index < step ? <Check size={15} /> : index + 1}</span><strong>{label}</strong></button>
            {index < steps.length - 1 && <ChevronRight size={14} className="step-chevron" />}
          </li>)}
        </ol>
        <form onSubmit={submit} className="wizard-form">
          <div className="wizard-content">
            <header className="wizard-heading"><h2>{stepHeading}</h2><p>{stepDetail}</p></header>
            <Alert message={issue} />
            {step === 0 && <div className="choices">
              {business.services.map(item => <button key={item.id} type="button" className={`choice${item.id === serviceId ? ' selected' : ''}`}
                aria-pressed={item.id === serviceId} onClick={() => {
                  if (item.id !== serviceId) {
                    setServiceId(item.id)
                    setStaffId(null)
                    setStart(null)
                  }
                }}>
                <span className="tile-icon mint"><Scissors size={19} /></span>
                <span className="choice-text"><strong>{item.name}</strong>{item.description && <small>{item.description}</small>}</span>
                <span className="choice-detail">{item.price !== null && <strong>{money(item.price)}</strong>}<small><Clock3 size={13} />{item.duration} dk</small></span>
                <span className="choice-indicator">{item.id === serviceId && <Check size={13} />}</span>
              </button>)}
            </div>}
            {step === 1 && <div className="choices">
              <button type="button" className={`choice${staffId === null ? ' selected' : ''}`} aria-pressed={staffId === null}
                onClick={() => { setStaffId(null); setStart(null) }}>
                <span className="tile-icon mint"><Users size={19} /></span>
                <span className="choice-text"><strong>Fark etmez</strong><small>Müsait bir çalışan atanır.</small></span>
                <span className="choice-indicator">{staffId === null && <Check size={13} />}</span>
              </button>
              {staff.map(item => <button key={item.id} type="button" className={`choice${staffId === item.id ? ' selected' : ''}`}
                aria-pressed={staffId === item.id} onClick={() => { setStaffId(item.id); setStart(null) }}>
                <Avatar name={item.name} color={item.color} />
                <span className="choice-text"><strong>{item.name}</strong><small>{item.role}</small></span>
                <span className="choice-indicator">{staffId === item.id && <Check size={13} />}</span>
              </button>)}
            </div>}
            {step === 2 && <>
              <DayPicker today={business.today} lastDate={business.lastDate} date={date} onChange={value => {
                setDate(value)
                setStart(null)
                setIssue('')
              }} />
              <TimeOptions {...slots} slots={slots.data} selected={start} timezone={business.timezone} onChange={setStart} />
            </>}
            {step === 3 && <>
              <CustomerFields customer={customer} onChange={setCustomer} />
              <p className="form-note">İletişim bilgilerin randevunun yönetilebilmesi için işletmeyle paylaşılır.</p>
            </>}
          </div>
          <footer className="wizard-footer">
            {step > 0 && <Button variant="ghost" disabled={working} onClick={() => move(step - 1)}><ArrowLeft size={17} /> Geri</Button>}
            {step < 3
              ? <Button className="wizard-next" disabled={(step === 0 && !serviceId) || (step === 2 && !slot)}
                onClick={() => move(step + 1)}>Devam et <ArrowRight size={17} /></Button>
              : <Button className="wizard-next" type="submit" disabled={working}>{business.autoConfirm ? 'Randevuyu onayla' : 'Talebi gönder'} <ArrowRight size={17} /></Button>}
          </footer>
        </form>
      </section>
      <aside className="card booking-summary">
        <span className="tile-icon mint"><CalendarDays size={21} /></span>
        <h2>Randevu özeti</h2>
        <dl>
          <div><dt>Hizmet</dt><dd>{service?.name || 'Seçilmedi'}</dd></div>
          <div><dt>Çalışan</dt><dd>{service ? employee?.name ?? 'Fark etmez' : 'Seçilmedi'}</dd></div>
          <div><dt>Tarih</dt><dd>{start ? formatDate(date, { day: 'numeric', month: 'long' }) : 'Seçilmedi'}</dd></div>
          <div><dt>Saat</dt><dd>{start ? clock(start, business.timezone) : 'Seçilmedi'}</dd></div>
          {service && <div><dt>Süre</dt><dd>{service.duration} dk</dd></div>}
        </dl>
        {service?.price != null && <div className="summary-price"><span>Toplam</span><strong>{money(service.price)}</strong></div>}
      </aside>
    </div>}
  </main>
}

function downloadCalendar(receipt: Receipt, token: string) {
  const date = (value: number) => new Date(value).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z')
  const escape = (value: string) => value.replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n').replace(/([,;])/g, '\\$1')
  const content = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Vakit//Randevu//TR', 'BEGIN:VEVENT',
    `UID:${token.slice(0, 20)}@vakit`, `DTSTAMP:${date(Date.now())}`,
    `DTSTART:${date(receipt.startsAt)}`, `DTEND:${date(receipt.endsAt)}`,
    `SUMMARY:${escape(`${receipt.serviceName} · ${receipt.businessName}`)}`,
    `LOCATION:${escape(receipt.address)}`, 'END:VEVENT', 'END:VCALENDAR', '',
  ].join('\r\n')
  const url = URL.createObjectURL(new Blob([content], { type: 'text/calendar;charset=utf-8' }))
  const link = document.createElement('a')
  link.href = url
  link.download = 'randevu.ics'
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function ReceiptPage() {
  const { token = '' } = useParams()
  const path = `/receipts/${encodeURIComponent(token)}`
  const [revision, setRevision] = useState(0)
  const [activeReceipt, setActiveReceipt] = useState<{ token: string; receipt: Receipt } | null>(null)
  const [confirm, setConfirm] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [copied, setCopied] = useState(false)
  const remote = useRemote<Receipt>(path, revision)
  const receipt = activeReceipt?.token === token ? activeReceipt.receipt : remote.data

  useEffect(() => {
    document.title = 'Randevunu görüntüle · Vakit'
  }, [])
  useEffect(() => {
    if (receipt?.status !== 'pending') return
    const timer = window.setInterval(() => setRevision(value => value + 1), 15_000)
    return () => window.clearInterval(timer)
  }, [receipt?.status])

  async function cancel() {
    setError('')
    setBusy(true)
    try {
      const updated = await api<Receipt>(`${path}/cancel`, { method: 'POST', body: {} })
      setActiveReceipt({ token, receipt: updated })
      setConfirm(false)
    } catch (failure) {
      setError(errorMessage(failure))
    } finally {
      setBusy(false)
    }
  }

  async function copyReceipt() {
    try {
      await copyText(window.location.href)
      setCopied(true)
    } catch {
      setError('Bağlantı kopyalanamadı. Adres çubuğundan kopyalayabilirsin.')
    }
  }

  return <div className="public-layout"><PublicHeader />
    <main className="receipt-main">
      {remote.loading && !receipt ? <Loading /> : !receipt ?
        <div className="card"><Empty icon={CalendarX2} title={remote.error || 'Randevu bulunamadı'} /></div> :
        <section className="card receipt">
          <div className={`receipt-emblem ${receipt.status}`}>
            {receipt.status === 'confirmed' ? <CalendarCheck size={31} /> : receipt.status === 'pending' ? <Clock3 size={31} /> : <CalendarX2 size={31} />}
          </div>
          <h1>{receipt.status === 'confirmed' ? 'Randevun onaylandı' : receipt.status === 'pending' ? 'Randevu talebin alındı' : 'Randevun iptal edildi'}</h1>
          <p>{receipt.status === 'pending' ? 'İşletme talebini değerlendirecek. Son durumu bu bağlantıdan görebilirsin.' :
            receipt.status === 'confirmed' ? 'Randevu bilgilerini görmek için bu bağlantıyı saklayabilirsin.' : 'İstersen işletmenin sayfasından yeni bir randevu alabilirsin.'}</p>
          <div className="receipt-details">
            <div className="receipt-business"><strong>{receipt.businessName}</strong><Status value={receipt.status} /></div>
            <dl>
              <div><dt>Hizmet</dt><dd>{receipt.serviceName}</dd></div>
              <div><dt>Çalışan</dt><dd>{receipt.staffName}</dd></div>
              <div><dt>Tarih</dt><dd>{formatDate(localDate(receipt.timezone, receipt.startsAt))}</dd></div>
              <div><dt>Saat</dt><dd>{clock(receipt.startsAt, receipt.timezone)} – {clock(receipt.endsAt, receipt.timezone)}</dd></div>
              {receipt.price !== null && <div><dt>Tutar</dt><dd>{money(receipt.price)}</dd></div>}
              {receipt.address && <div><dt>Adres</dt><dd>{receipt.address}</dd></div>}
            </dl>
          </div>
          {!confirm && <Alert message={error} />}
          <div className="receipt-actions">
            <Button variant="secondary" onClick={copyReceipt}><Copy size={17} /> {copied ? 'Bağlantı kopyalandı' : 'Takip bağlantısını kopyala'}</Button>
            {receipt.status === 'confirmed' && <Button variant="secondary" onClick={() => downloadCalendar(receipt, token)}><Download size={17} /> Takvime ekle</Button>}
          </div>
          <footer className="receipt-footer">
            <Link to={`/r/${receipt.businessSlug}`}><ArrowLeft size={16} /> {receipt.businessName}</Link>
            {receipt.canCancel && <button className="text-danger" type="button" onClick={() => { setError(''); setConfirm(true) }}>Randevuyu iptal et</button>}
          </footer>
        </section>}
    </main>
    {confirm && <Dialog title="Randevuyu iptal et" description="İşletme iptalden haberdar olacak ve seçtiğin saat tekrar açılacak." onClose={() => { if (!busy) setConfirm(false) }}>
      <Alert message={error} />
      <div className="dialog-actions"><Button variant="secondary" onClick={() => setConfirm(false)} disabled={busy}>Vazgeç</Button>
        <Button variant="danger" disabled={busy} onClick={cancel}>Randevuyu iptal et</Button></div>
    </Dialog>}
  </div>
}
