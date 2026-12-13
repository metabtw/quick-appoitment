import { useState } from 'react'
import type { FormEvent } from 'react'
import { Clock3, Pencil, Plus, Scissors, UsersRound } from 'lucide-react'
import type { Service, Staff } from '../../shared/contracts.js'
import { api, errorMessage } from './api'
import { copyHours, money } from './format'
import { HoursEditor } from './hours'
import { usePanel } from './panel-context'
import { Alert, Avatar, Button, Dialog, Empty, Field, PageHeading, Toggle } from './ui'

export function ServicesPage() {
  const { workspace } = usePanel()
  const [editing, setEditing] = useState<Service | null>()
  return <>
    <PageHeading title="Hizmetler" description="Hizmet sürelerini, fiyatları ve hizmeti kimin vereceğini belirle."
      action={<Button onClick={() => setEditing(null)}><Plus size={18} /> Hizmet ekle</Button>} />
    {workspace.services.length ? <div className="catalog-grid">
      {workspace.services.map((item, index) => {
        const team = workspace.staff.filter(employee => item.staffIds.includes(employee.id))
        return <section className="card catalog-card" key={item.id}>
          <div className="catalog-top"><span className={`tile-icon ${['mint', 'peach', 'blue'][index % 3]}`}><Scissors size={21} /></span>
            <span className={`tag${item.active ? ' tag-active' : ''}`}>{item.active ? 'Aktif' : 'Pasif'}</span></div>
          <h2>{item.name}</h2>
          {item.description && <p>{item.description}</p>}
          <div className="catalog-meta"><span><Clock3 size={16} />{item.duration} dk{item.buffer > 0 && ` + ${item.buffer} dk ara`}</span>
            {item.price !== null && <strong>{money(item.price)}</strong>}</div>
          <div className="catalog-footer">
            <div className="catalog-team" title={team.map(employee => employee.name).join(', ')}>
              {team.length ? team.slice(0, 3).map(employee => <Avatar key={employee.id} name={employee.name} color={employee.color} size="small" />) :
                <span>Çalışan atanmadı</span>}
              {team.length > 3 && <small>+{team.length - 3}</small>}
            </div>
            <Button variant="secondary" onClick={() => setEditing(item)} aria-label={`${item.name} hizmetini düzenle`}><Pencil size={15} /> Düzenle</Button>
          </div>
        </section>
      })}
    </div> : <section className="card"><Empty icon={Scissors} title="İlk hizmetini ekle"
      description="Müşteriler randevu sayfanda aktif hizmetleri görecek."
      action={<Button onClick={() => setEditing(null)}><Plus size={17} /> Hizmet ekle</Button>} /></section>}
    {editing !== undefined && <ServiceEditor service={editing} onClose={() => setEditing(undefined)} />}
  </>
}

function ServiceEditor({ service, onClose }: { service: Service | null; onClose: () => void }) {
  const { workspace, refresh, showToast } = usePanel()
  const first = workspace.staff.find(employee => employee.active)
  const [staffIds, setStaffIds] = useState<number[]>(service?.staffIds ?? (first ? [first.id] : []))
  const [active, setActive] = useState(service?.active ?? true)
  const [busy, setBusy] = useState(false)
  const [issue, setIssue] = useState('')

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    setBusy(true)
    setIssue('')
    try {
      await api(service ? `/panel/services/${service.id}` : '/panel/services', {
        method: service ? 'PUT' : 'POST',
        body: {
          name: form.get('name'), description: form.get('description'),
          duration: Number(form.get('duration')), buffer: Number(form.get('buffer')),
          price: form.get('price') === '' ? null : Math.round(Number(form.get('price')) * 100),
          active, staffIds,
        },
      })
      refresh()
      showToast(service ? 'Hizmet güncellendi.' : 'Hizmet eklendi.')
      onClose()
    } catch (failure) {
      setIssue(errorMessage(failure))
    } finally {
      setBusy(false)
    }
  }

  return <Dialog title={service ? 'Hizmeti düzenle' : 'Hizmet ekle'} onClose={() => { if (!busy) onClose() }}>
    <form className="form-stack" onSubmit={save}>
      <Field label="Hizmet adı"><input name="name" defaultValue={service?.name} required minLength={2} maxLength={80} placeholder="Örneğin Saç kesimi" /></Field>
      <Field label="Açıklama (isteğe bağlı)"><textarea name="description" defaultValue={service?.description} maxLength={320} rows={2} /></Field>
      <div className="fields-grid three-fields">
        <Field label="Hizmet süresi (dk)"><input name="duration" type="number" min={5} max={480} required defaultValue={service?.duration ?? 30} /></Field>
        <Field label="Hazırlık arası (dk)"><input name="buffer" type="number" min={0} max={120} required defaultValue={service?.buffer ?? 0} /></Field>
        <Field label="Fiyat (₺)"><input name="price" type="number" min={0} max={1_000_000} step="0.01" defaultValue={service?.price != null ? service.price / 100 : ''} /></Field>
      </div>
      <fieldset className="checkbox-group">
        <legend>Hizmeti veren ekip üyeleri</legend>
        <div className="checkbox-options">
          {workspace.staff.map(employee => <label key={employee.id}>
            <input type="checkbox" checked={staffIds.includes(employee.id)} onChange={event => setStaffIds(ids =>
              event.target.checked ? [...ids, employee.id] : ids.filter(id => id !== employee.id))} />
            {employee.name}{employee.active ? '' : ' (pasif)'}
          </label>)}
        </div>
        {!staffIds.length && <small>Randevu sayfasında görünmesi için en az bir aktif çalışan ata.</small>}
      </fieldset>
      <Toggle label="Aktif hizmet" description="Hizmet müşteri sayfasında seçilebilir." checked={active} onChange={setActive} />
      <Alert message={issue} />
      <div className="dialog-actions"><Button variant="secondary" onClick={onClose} disabled={busy}>Vazgeç</Button>
        <Button type="submit" disabled={busy}>Hizmeti kaydet</Button></div>
    </form>
  </Dialog>
}

export function StaffPage() {
  const { workspace } = usePanel()
  const [editing, setEditing] = useState<Staff | null>()
  return <>
    <PageHeading title="Ekip" description="Randevulara atanacak ekip üyelerini ve çalışma saatlerini yönet."
      action={<Button onClick={() => setEditing(null)}><Plus size={18} /> Ekip üyesi ekle</Button>} />
    {workspace.staff.length ? <div className="catalog-grid">
      {workspace.staff.map(employee => {
        const serviceNames = workspace.services.filter(item => item.staffIds.includes(employee.id)).map(item => item.name)
        return <section className="card catalog-card" key={employee.id}>
          <div className="catalog-top"><Avatar name={employee.name} color={employee.color} size="large" />
            <span className={`tag${employee.active ? ' tag-active' : ''}`}>{employee.active ? 'Aktif' : 'Pasif'}</span></div>
          <h2>{employee.name}</h2>
          {employee.role && <p>{employee.role}</p>}
          <div className="catalog-meta"><span><Clock3 size={16} />{employee.hours ? 'Kişiye özel saatler' : 'İşletme saatleri'}</span></div>
          <div className="staff-assigned" title={serviceNames.join(', ')}>{serviceNames.length ? serviceNames.join(' · ') : 'Hizmet atanmadı'}</div>
          <div className="catalog-footer staff-footer">
            <Button variant="secondary" onClick={() => setEditing(employee)} aria-label={`${employee.name} ekip üyesini düzenle`}><Pencil size={15} /> Düzenle</Button>
          </div>
        </section>
      })}
    </div> : <section className="card"><Empty icon={UsersRound} title="Ekibini oluştur" action={<Button onClick={() => setEditing(null)}>Ekip üyesi ekle</Button>} /></section>}
    {editing !== undefined && <StaffEditor employee={editing} onClose={() => setEditing(undefined)} />}
  </>
}

const colors = ['Yeşil', 'Turuncu', 'Mor', 'Mavi', 'Pembe', 'Toprak']

function StaffEditor({ employee, onClose }: { employee: Staff | null; onClose: () => void }) {
  const { workspace, refresh, showToast } = usePanel()
  const [color, setColor] = useState(employee?.color ?? workspace.staff.length % 6)
  const [active, setActive] = useState(employee?.active ?? true)
  const [customHours, setCustomHours] = useState(Boolean(employee?.hours))
  const [hours, setHours] = useState(() => copyHours(employee?.hours ?? workspace.business.hours))
  const [busy, setBusy] = useState(false)
  const [issue, setIssue] = useState('')

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    setBusy(true)
    setIssue('')
    try {
      await api(employee ? `/panel/staff/${employee.id}` : '/panel/staff', {
        method: employee ? 'PUT' : 'POST',
        body: { name: form.get('name'), role: form.get('role'), color, hours: customHours ? hours : null, active },
      })
      refresh()
      showToast(employee ? 'Ekip üyesi güncellendi.' : 'Ekip üyesi eklendi. Hizmetler ekranından hizmet atayabilirsin.')
      onClose()
    } catch (failure) {
      setIssue(errorMessage(failure))
    } finally {
      setBusy(false)
    }
  }

  return <Dialog title={employee ? 'Ekip üyesini düzenle' : 'Ekip üyesi ekle'} onClose={() => { if (!busy) onClose() }} wide>
    <form className="form-stack" onSubmit={save}>
      <div className="fields-grid">
        <Field label="Ad ve soyad"><input name="name" defaultValue={employee?.name} required minLength={2} maxLength={80} /></Field>
        <Field label="Uzmanlık veya görev (isteğe bağlı)"><input name="role" defaultValue={employee?.role} maxLength={60} /></Field>
      </div>
      <fieldset className="checkbox-group">
        <legend>Takvim rengi</legend>
        <div className="colors">{colors.map((label, index) => <button type="button" key={label} className={`color-swatch palette-${index}${index === color ? ' selected' : ''}`}
          aria-label={label} aria-pressed={index === color} onClick={() => setColor(index)} />)}</div>
      </fieldset>
      <Toggle label="Aktif ekip üyesi" description="Uygun olduğu hizmetler için müşteri sayfasında seçilebilir." checked={active} onChange={setActive} />
      <Toggle label="Kişiye özel çalışma saatleri" description="Kişiye özel saatler işletmenin açık olduğu aralıklarda uygulanır." checked={customHours} onChange={setCustomHours} />
      {customHours && <HoursEditor value={hours} onChange={setHours} />}
      <Alert message={issue} />
      <div className="dialog-actions"><Button variant="secondary" onClick={onClose} disabled={busy}>Vazgeç</Button>
        <Button type="submit" disabled={busy}>Ekip üyesini kaydet</Button></div>
    </form>
  </Dialog>
}
