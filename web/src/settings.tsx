import { useId, useState } from 'react'
import type { FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { Bell, Building2, Check, Clock3, Copy, Download, ExternalLink, Link2, QrCode, Save } from 'lucide-react'
import { api, errorMessage } from './api'
import { bookingLink } from './format'
import { usePanel } from './panel-context'
import { Alert, Button, copyText, Field, Logo, PageHeading, Toggle, useQr } from './ui'

const commonZones = ['Europe/Istanbul', 'Europe/Berlin', 'Europe/London', 'Asia/Dubai', 'America/New_York', 'UTC']
const availableZones = typeof Intl.supportedValuesOf === 'function' ? Intl.supportedValuesOf('timeZone') : []

export function SettingsPage() {
  const { workspace, refresh, showToast } = usePanel()
  const { business, account, emailAvailable } = workspace
  const [rules, setRules] = useState({
    autoConfirm: business.autoConfirm, bookingOpen: business.bookingOpen, emailNotifications: business.emailNotifications && emailAvailable,
  })
  const [busy, setBusy] = useState(false)
  const [issue, setIssue] = useState('')
  const otherZones = [...new Set([business.timezone, ...availableZones])].filter(zone => !commonZones.includes(zone))

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = Object.fromEntries(new FormData(event.currentTarget))
    setIssue('')
    setBusy(true)
    try {
      await api('/panel/business', {
        method: 'PUT', body: { ...form, ...rules, advanceDays: Number(form.advanceDays), slotStep: Number(form.slotStep), minNotice: Number(form.minNotice) },
      })
      refresh()
      showToast('İşletme ayarları kaydedildi.')
    } catch (failure) {
      setIssue(errorMessage(failure))
    } finally {
      setBusy(false)
    }
  }

  return <>
    <PageHeading title="Ayarlar" description="İşletme profilini, randevu kurallarını ve bildirimlerini düzenle." />
    <form className="settings-form" onSubmit={save}>
      <div className="settings-grid">
        <section className="card editor-card">
          <header className="editor-heading"><span className="tile-icon mint"><Building2 size={21} /></span>
            <div><h2>İşletme profili</h2><p>Bu bilgiler müşteri sayfanda görünür.</p></div></header>
          <div className="form-stack">
            <Field label="İşletme adı"><input name="name" defaultValue={business.name} minLength={2} maxLength={80} required /></Field>
            <Field label="İşletme kategorisi"><input name="category" defaultValue={business.category} maxLength={60} placeholder="Örneğin Güzellik stüdyosu" /></Field>
            <Field label="Adres"><input name="address" defaultValue={business.address} maxLength={240} /></Field>
            <Field label="Açıklama"><textarea name="description" defaultValue={business.description} maxLength={600} rows={3} /></Field>
          </div>
        </section>
        <section className="card editor-card">
          <header className="editor-heading"><span className="tile-icon blue"><Clock3 size={21} /></span><div><h2>Randevu kuralları</h2>
            <p>Randevuların ne zaman ve nasıl alınacağını belirle.</p></div></header>
          <div className="form-stack">
            <Field label="Saat dilimi"><select name="timezone" defaultValue={business.timezone}>
              <optgroup label="Sık kullanılan">{commonZones.map(zone => <option key={zone} value={zone}>{zone}</option>)}</optgroup>
              <optgroup label="Diğer saat dilimleri">{otherZones.map(zone => <option key={zone} value={zone}>{zone}</option>)}</optgroup>
            </select></Field>
            <div className="fields-grid">
              <Field label="Başlangıç aralığı"><select name="slotStep" defaultValue={business.slotStep}>
                {[5, 10, 15, 20, 30, 60].map(step => <option value={step} key={step}>{step} dakika</option>)}
              </select></Field>
              <Field label="Kaç gün ileriye açılacak?"><input name="advanceDays" type="number" min={1} max={180} required defaultValue={business.advanceDays} /></Field>
            </div>
            <Field label="En az ne kadar önce alınabilir? (dk)"><input name="minNotice" type="number" min={0} max={10080} required defaultValue={business.minNotice} /></Field>
            <Toggle label="Randevu kabulü" description="Müşteriler bağlantından randevu oluşturabilir." checked={rules.bookingOpen}
              onChange={bookingOpen => setRules({ ...rules, bookingOpen })} />
            <Toggle label="Otomatik onay" description={rules.autoConfirm ? 'Yeni randevular hemen onaylanır.' : 'Yeni talepleri panelden onaylarsın.'}
              checked={rules.autoConfirm} onChange={autoConfirm => setRules({ ...rules, autoConfirm })} />
          </div>
        </section>
        <section className="card editor-card">
          <header className="editor-heading"><span className="tile-icon peach"><Bell size={21} /></span><div><h2>Bildirimler</h2>
            <p>Yeni talepleri, onayları ve iptalleri paneldeki bildirim kutusunda gör.</p></div></header>
          <Toggle label="Onay e-postası" description={emailAvailable ? `${account.email} adresine gönderilir.` : 'Bu hesap için SMTP e-posta kanalı yapılandırılmamış.'}
            checked={rules.emailNotifications} disabled={!emailAvailable} onChange={emailNotifications => setRules({ ...rules, emailNotifications })} />
        </section>
      </div>
      <Alert message={issue} />
      <div className="editor-footer"><Button type="submit" disabled={busy}><Save size={17} /> Ayarları kaydet</Button></div>
    </form>
  </>
}

export function SharePage() {
  const { workspace, showToast } = usePanel()
  const { business, publicOrigin } = workspace
  const href = bookingLink(business, publicOrigin)
  const qr = useQr(href)
  const urlId = useId()
  const [issue, setIssue] = useState('')

  async function copy() {
    try {
      await copyText(href)
      setIssue('')
      showToast('Randevu bağlantısı kopyalandı.')
    } catch {
      setIssue('Bağlantı kopyalanamadı. Adresi aşağıdaki alandan seçebilirsin.')
    }
  }

  return <>
    <PageHeading title="Link ve QR" description="Müşterilerinin doğrudan randevu alabileceği sayfayı paylaş." />
    <div className="share-grid">
      <section className="card editor-card link-editor">
        <header className="editor-heading"><span className="tile-icon mint"><Link2 size={21} /></span><div><h2>Randevu bağlantısı</h2>
          <p>Bağlantıyı web sitende, sosyal medya profillerinde veya mesajlarında kullan.</p></div></header>
        <div className="field"><label className="field-name" htmlFor={urlId}>Randevu sayfası adresi</label>
          <div className="link-field">
            <input id={urlId} readOnly value={href} onFocus={event => event.currentTarget.select()} />
            <Button onClick={copy}><Copy size={17} /> Kopyala</Button>
          </div>
        </div>
        <Alert message={issue} />
        <div className="link-editor-footer">
          <a className="button button-secondary" href={href} target="_blank" rel="noreferrer">Müşteri sayfasını aç <ExternalLink size={16} /></a>
          {business.bookingOpen ? <span className="tag tag-active"><Check size={14} /> Randevu kabulü açık</span> :
            <Link to="/panel/ayarlar" className="link-button">Randevu kabulünü aç</Link>}
        </div>
      </section>
      <section className="card editor-card qr-editor">
        <header className="editor-heading"><span className="tile-icon blue"><QrCode size={21} /></span><div><h2>QR kodu</h2>
          <p>Müşteriler kodu kameralarıyla okutarak sayfanı açabilir.</p></div></header>
        <div className="qr-sheet">{qr && <img src={qr} width={206} height={206} alt={`${business.name} randevu QR kodu`} />}
          <strong>{business.name}</strong><Logo subtle /></div>
        {qr && <a className="button button-primary qr-download" href={qr} download={`${business.slug}-randevu-qr.png`}><Download size={17} /> QR kodunu indir</a>}
      </section>
    </div>
  </>
}
