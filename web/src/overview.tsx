import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight, Calendar, CalendarCheck2, CalendarDays, Clock3, Copy, ExternalLink, Hourglass, Link2, Plus, QrCode, Scissors } from 'lucide-react'
import type { Appointment, Dashboard } from '../../shared/contracts.js'
import { useRemote } from './api'
import { bookingLink, clock, formatDate, localDate } from './format'
import { usePanel } from './panel-context'
import { Alert, Avatar, Button, copyText, Empty, Loading, PageHeading, Status, useQr } from './ui'

export function Overview() {
  const { workspace, revision, openBooking } = usePanel()
  const { business, account } = workspace
  const { data, loading, error } = useRemote<Dashboard>('/panel/dashboard', revision)
  const [tomorrow, setTomorrow] = useState(false)
  const selected = tomorrow ? data?.nextDay : data?.daily
  const displayDate = data?.today ?? localDate(business.timezone)
  return <>
    <PageHeading title={`Merhaba, ${account.name.split(' ')[0]}!`}
      description="Randevularını ve işletmenin takvimini buradan takip et."
      action={<div className="date-tag"><CalendarDays size={17} />{formatDate(displayDate, { day: 'numeric', month: 'long', weekday: 'long' })}</div>} />
    <Alert message={error} />
    <div className="metrics">
      <Metric icon={CalendarCheck2} color="mint" label="Bugünkü randevular" value={data?.todayCount} detail={data ? `${data.confirmedToday} onaylandı` : 'Bugün'} />
      <Metric icon={Hourglass} color="peach" label="Onay bekleyen" value={data?.pendingCount} detail="Yaklaşan talepler" to="/panel/randevular?durum=pending" />
      <Metric icon={CalendarDays} color="blue" label="Haftalık randevular" value={data?.weekCount} detail="Önümüzdeki 7 gün" />
    </div>
    <div className="dashboard-grid">
      <section className="card agenda">
        <header className="section-heading">
          <div><h2>Günün programı</h2><p>{formatDate(data ? tomorrow ? data.tomorrow : data.today : displayDate)}</p></div>
          <div className="segmented" aria-label="Program günü">
            <button type="button" className={!tomorrow ? 'active' : ''} aria-pressed={!tomorrow} onClick={() => setTomorrow(false)}>Bugün</button>
            <button type="button" className={tomorrow ? 'active' : ''} aria-pressed={tomorrow} onClick={() => setTomorrow(true)}>Yarın</button>
          </div>
        </header>
        {loading ? <Loading /> : selected?.length ? <AgendaRows items={selected} /> : <Empty
          icon={workspace.services.length ? Calendar : Scissors}
          title={workspace.services.length ? 'Bu gün için randevu yok' : 'İlk hizmetini ekle'}
          description={workspace.services.length ? 'Panelden yeni bir randevu oluşturabilirsin.' : 'Süreyi ve hizmeti veren ekip üyelerini belirlediğinde müşteri sayfan randevu almaya hazır olur.'}
          action={workspace.services.length ?
            <Button variant="secondary" onClick={openBooking}><Plus size={17} /> Randevu oluştur</Button> :
            <Link className="button button-secondary" to="/panel/hizmetler"><Plus size={17} /> Hizmetlere git</Link>}
        />}
        <footer className="agenda-footer"><Link to="/panel/randevular">Tüm randevuları gör <ArrowRight size={16} /></Link></footer>
      </section>
      <div className="dashboard-aside">
        <ShareTile />
        <PendingTile items={data?.pendingPreview ?? []} total={data?.pendingCount ?? 0} />
      </div>
    </div>
  </>
}

function Metric({ icon: Icon, color, label, value, detail, to }: {
  icon: typeof CalendarDays
  color: string
  label: string
  value?: number
  detail: string
  to?: string
}) {
  const body = <>
    <span className={`tile-icon ${color}`}><Icon size={20} /></span>
    <div className="metric-label">{label}{to && <ArrowRight size={16} />}</div>
    <div className="metric-bottom"><strong>{value ?? '–'}</strong><span>{detail}</span></div>
  </>
  return to ? <Link className="card metric metric-link" to={to}>{body}</Link> : <div className="card metric">{body}</div>
}

function AgendaRows({ items }: { items: Appointment[] }) {
  const { workspace, openAppointment } = usePanel()
  const zone = workspace.business.timezone
  return <div className="agenda-list">
    <div className="agenda-labels"><span>Saat</span><span>Müşteri / Hizmet</span><span className="agenda-worker">Çalışan</span><span>Durum</span></div>
    {items.map(item => <button type="button" className="agenda-row" key={item.id} onClick={() => openAppointment(item.id)}>
      <span className={`agenda-time line-${item.status}`}><strong>{clock(item.startsAt, zone)}</strong><small>{clock(item.endsAt, zone)}</small></span>
      <span className="agenda-customer"><Avatar name={item.customerName} color={item.staffColor} /><span><strong>{item.customerName}</strong><small>{item.serviceName}</small></span></span>
      <span className="agenda-worker">{item.staffName}</span>
      <Status value={item.status} />
    </button>)}
  </div>
}

function ShareTile() {
  const { workspace, showToast } = usePanel()
  const { business, publicOrigin } = workspace
  const href = bookingLink(business, publicOrigin)
  const qr = useQr(href)

  async function copy() {
    try {
      await copyText(href)
      showToast('Randevu bağlantısı kopyalandı.')
    } catch {
      showToast('Kopyalanamadı. Paylaşım sayfasından bağlantıyı seçebilirsin.')
    }
  }

  return <section className="share-tile">
    <div className="share-top">
      <span className="share-icon"><Link2 size={21} /></span>
      <div className="share-preview">{qr ? <img src={qr} width={88} height={88} alt="Randevu sayfasının QR kodu" /> : <QrCode size={34} />}</div>
    </div>
    <h2>Randevu sayfan</h2>
    <p>{business.bookingOpen ? 'Bağlantını paylaş, müşterilerin kendi randevusunu oluştursun.' : 'Randevu kabulü kapalı. Dilediğinde ayarlardan tekrar açabilirsin.'}</p>
    <div className="share-address"><span title={href}>/r/{business.slug}</span><button type="button" onClick={copy} aria-label="Randevu bağlantısını kopyala"><Copy size={16} /></button></div>
    <div className="share-links">
      <Link to="/panel/paylas">Link ve QR <ArrowRight size={15} /></Link>
      <a href={href} target="_blank" rel="noreferrer" aria-label="Randevu sayfasını aç" title="Randevu sayfasını aç"><ExternalLink size={16} /></a>
    </div>
  </section>
}

function PendingTile({ items, total }: { items: Appointment[]; total: number }) {
  const { openAppointment, workspace } = usePanel()
  const zone = workspace.business.timezone
  return <section className="card pending-tile">
    <div className="pending-title"><span className="tile-icon peach"><Clock3 size={18} /></span><h2>Bekleyen talepler</h2><span className="pending-count">{total}</span></div>
    {items.length ? <div className="pending-list">
      {items.map(item => <button className="pending-row" type="button" onClick={() => openAppointment(item.id)} key={item.id}>
        <span><strong>{item.customerName}</strong><small>{item.serviceName}</small></span>
        <span>{formatDate(localDate(zone, item.startsAt), { day: 'numeric', month: 'short' })}<br />{clock(item.startsAt, zone)}</span>
      </button>)}
    </div> : <p className="pending-empty">Onay bekleyen randevu yok.</p>}
  </section>
}
