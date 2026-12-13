import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, NavLink, Navigate, Route, Routes, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import {
  ArrowRight, Bell, Building2, CalendarDays, Check, ChevronRight, Clock3,
  LayoutDashboard, LogOut, Menu, Plus, QrCode, Scissors, Settings, UsersRound,
} from 'lucide-react'
import type { Account, Notification, Workspace } from '../../shared/contracts.js'
import { api, errorMessage, useRemote } from './api'
import { AppointmentDetails, AppointmentsPage, NewAppointment } from './appointments'
import { ServicesPage, StaffPage } from './catalog'
import { clock, formatDate, localDate } from './format'
import { HoursPage } from './hours'
import { Overview } from './overview'
import { PanelContext, usePanel } from './panel-context'
import { SettingsPage, SharePage } from './settings'
import { Alert, Avatar, Button, IconButton, Loading, Logo, Toast } from './ui'

const navigation = [
  { to: '/', label: 'Genel bakış', icon: LayoutDashboard },
  { to: '/panel/randevular', label: 'Randevular', icon: CalendarDays },
  { to: '/panel/calisma-saatleri', label: 'Çalışma saatleri', icon: Clock3 },
  { to: '/panel/hizmetler', label: 'Hizmetler', icon: Scissors },
  { to: '/panel/ekip', label: 'Ekip', icon: UsersRound },
  { to: '/panel/paylas', label: 'Link ve QR', icon: QrCode },
  { to: '/panel/ayarlar', label: 'Ayarlar', icon: Settings },
]

export function Panel() {
  const location = useLocation()
  const initialPath = useRef(location.pathname)
  const [retry, setRetry] = useState(0)
  const [state, setState] = useState<{ account: Account | null; error?: string }>()
  useEffect(() => {
    const controller = new AbortController()
    async function initialize() {
      const session = await api<{ account: Account | null; demoEnabled: boolean }>('/auth/session', { signal: controller.signal })
      if (controller.signal.aborted) return
      if (!session.account && session.demoEnabled && initialPath.current === '/') {
        const { account } = await api<{ account: Account }>('/auth/demo', { method: 'POST', body: {}, signal: controller.signal })
        if (!controller.signal.aborted) setState({ account })
      } else setState({ account: session.account })
    }
    initialize().catch(failure => {
      if (!controller.signal.aborted) setState({ account: null, error: errorMessage(failure) })
    })
    return () => controller.abort()
  }, [retry])

  if (!state) return <div className="entry-state"><Logo /><Loading label="Çalışma alanı açılıyor…" /></div>
  if (state.error) return <div className="entry-state"><Logo /><Alert message={state.error} /><Button onClick={() => setRetry(value => value + 1)}>Tekrar dene</Button></div>
  if (!state.account) return <Navigate replace to={location.pathname === '/' ? '/giris' : `/giris?sonra=${encodeURIComponent(location.pathname + location.search)}`} />
  return <AuthenticatedPanel />
}

function AuthenticatedPanel() {
  const [revision, setRevision] = useState(0)
  const refresh = useCallback(() => setRevision(value => value + 1), [])
  const [toast, setToast] = useState<{ message: string; key: number }>()
  const { data: workspace, error } = useRemote<Workspace>('/panel/workspace', revision)
  const [mobileOpen, setMobileOpen] = useState(false)
  const [booking, setBooking] = useState(false)
  const [logoutError, setLogoutError] = useState('')
  const [params, setParams] = useSearchParams()
  const location = useLocation()
  const navigate = useNavigate()
  const itemId = Number(params.get('randevu'))
  const selected = Number.isSafeInteger(itemId) && itemId > 0 ? itemId : null
  const heading = navigation.find(item => item.to === location.pathname)?.label ?? 'Genel bakış'

  useEffect(() => {
    document.title = `${heading} · Vakit`
    setMobileOpen(false)
  }, [heading])

  useEffect(() => {
    if (!toast) return
    const timer = setTimeout(() => setToast(undefined), 4200)
    return () => clearTimeout(timer)
  }, [toast])

  useEffect(() => {
    if (!mobileOpen) return
    function keydown(event: KeyboardEvent) {
      if (event.key === 'Escape') setMobileOpen(false)
    }
    document.addEventListener('keydown', keydown)
    return () => document.removeEventListener('keydown', keydown)
  }, [mobileOpen])


  function showToast(message: string) {
    setToast({ message, key: Date.now() })
  }

  function openAppointment(id: number) {
    const next = new URLSearchParams(params)
    next.set('randevu', String(id))
    setParams(next)
  }

  function closeAppointment() {
    const next = new URLSearchParams(params)
    next.delete('randevu')
    setParams(next, { replace: true })
  }

  async function logout() {
    setLogoutError('')
    try {
      await api('/auth/logout', { method: 'POST', body: {} })
      navigate('/giris', { replace: true })
    } catch (failure) {
      setLogoutError(errorMessage(failure))
    }
  }

  if (!workspace) return <div className="entry-state"><Logo />
    {error ? <><Alert message={error} /><Button variant="secondary" onClick={refresh}>Tekrar dene</Button><Link to="/giris">Giriş yap</Link></> : <Loading />}
  </div>
  const { account, business } = workspace

  const navLinks = (items: typeof navigation) => items.map(({ to, label, icon: Icon }) => <NavLink
    key={to} to={to} end className={({ isActive }) => `sidebar-link${isActive ? ' active' : ''}`} onClick={() => setMobileOpen(false)}>
    <Icon size={19} strokeWidth={1.9} /><span>{label}</span>
  </NavLink>)

  return <PanelContext.Provider value={{ workspace, refresh, revision, showToast, openAppointment, openBooking: () => setBooking(true) }}>
    <div className="shell">
      <a className="skip-link" href="#icerik">İçeriğe geç</a>
      {mobileOpen && <button className="sidebar-overlay" type="button" aria-label="Menüyü kapat" onClick={() => setMobileOpen(false)} />}
      <aside className={`sidebar${mobileOpen ? ' sidebar-open' : ''}`} id="vakit-menu">
        <Link to="/" className="sidebar-brand" aria-label="Vakit genel bakış" onClick={() => setMobileOpen(false)}><Logo /></Link>
        <Link to="/panel/ayarlar" className="workspace-link" onClick={() => setMobileOpen(false)}>
          <span className="workspace-icon"><Building2 size={19} /></span>
          <span className="workspace-name"><strong>{business.name}</strong><small>{account.demo ? 'Demo çalışma alanı' : 'İşletme paneli'}</small></span>
          <ChevronRight size={16} className="workspace-chevron" />
        </Link>
        <nav aria-label="Panel menüsü" className="sidebar-navigation">
          <div className="nav-group"><span className="nav-label">Çalışma alanı</span>{navLinks(navigation.slice(0, 5))}</div>
          <div className="nav-group"><span className="nav-label">İşletme</span>{navLinks(navigation.slice(5))}</div>
        </nav>
        <div className="sidebar-footer">
          {account.demo && <Link to="/kayit" className="demo-link"><Plus size={16} /><span>İşletme hesabı oluştur</span><ArrowRight size={14} /></Link>}
          <div className="account-card">
            <Avatar name={account.name} color={2} />
            <span className="account-name"><strong>{account.name}</strong><small>İşletme sahibi</small></span>
            <IconButton label="Çıkış yap" onClick={logout}><LogOut size={17} /></IconButton>
          </div>
        </div>
      </aside>
      <div className="shell-body">
        <header className="topbar">
          <div className="topbar-place">
            <IconButton label={mobileOpen ? 'Menüyü kapat' : 'Menüyü aç'} className="mobile-menu" aria-controls="vakit-menu"
              aria-expanded={mobileOpen} onClick={() => setMobileOpen(value => !value)}><Menu size={23} /></IconButton>
            <div className="breadcrumbs"><span>Çalışma alanı</span><ChevronRight size={16} /><strong>{heading}</strong></div>
          </div>
          <div className="topbar-actions">
            <NotificationMenu />
            <Button className="top-new" onClick={() => setBooking(true)} aria-label="Yeni randevu"><Plus size={18} /><span>Yeni randevu</span></Button>
          </div>
        </header>
        <main className="panel-content" id="icerik">
          <Alert message={logoutError || error} />
          <Routes>
            <Route index element={<Overview />} />
            <Route path="panel/randevular" element={<AppointmentsPage />} />
            <Route path="panel/calisma-saatleri" element={<HoursPage />} />
            <Route path="panel/hizmetler" element={<ServicesPage />} />
            <Route path="panel/ekip" element={<StaffPage />} />
            <Route path="panel/paylas" element={<SharePage />} />
            <Route path="panel/ayarlar" element={<SettingsPage />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </main>
      </div>
      {booking && <NewAppointment onClose={() => setBooking(false)} />}
      {selected && <AppointmentDetails key={selected} id={selected} onClose={closeAppointment} />}
      {toast && <Toast key={toast.key} message={toast.message} onClose={() => setToast(undefined)} />}
    </div>
  </PanelContext.Provider>
}

const notificationLabels = {
  requested: 'Yeni randevu talebi',
  confirmed: 'Randevu onaylandı',
  cancelled: 'Randevu iptal edildi',
}

function NotificationMenu() {
  const { workspace, revision, refresh, openAppointment } = usePanel()
  const [open, setOpen] = useState(false)
  const [tick, setTick] = useState(0)
  const [issue, setIssue] = useState('')
  const trigger = useRef<HTMLButtonElement>(null)
  const root = useRef<HTMLDivElement>(null)
  const { data, error } = useRemote<{ items: Notification[]; unread: number }>('/panel/notifications', revision + tick)
  const zone = workspace.business.timezone
  const latest = data ? data.items[0]?.id ?? 0 : undefined
  const lastSeen = useRef(0)

  useEffect(() => {
    if (latest === undefined) return
    if (lastSeen.current && latest > lastSeen.current) refresh()
    lastSeen.current = latest || -1
  }, [latest, refresh])

  useEffect(() => {
    const timer = setInterval(() => setTick(value => value + 1), 15_000)
    return () => clearInterval(timer)
  }, [])

  useEffect(() => {
    if (!open) return
    function outside(event: PointerEvent) {
      if (event.target instanceof Node && !root.current?.contains(event.target)) setOpen(false)
    }
    function escape(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        trigger.current?.focus()
        setOpen(false)
      }
    }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('keydown', escape)
    }
  }, [open])

  async function markRead(id?: number) {
    try {
      await api('/panel/notifications/read', { method: 'POST', body: id ? { id } : {} })
      refresh()
    } catch (failure) {
      setIssue(errorMessage(failure))
    }
  }

  return <div className="notification-root" ref={root}>
    <button type="button" className="button button-secondary bell-button" aria-label={data?.unread ? `Bildirimler, ${data.unread} okunmamış` : 'Bildirimler'}
      aria-expanded={open} aria-controls="bildirimler" ref={trigger}
      onClick={() => { setOpen(value => !value); setIssue(''); setTick(value => value + 1) }}>
      <Bell size={19} />{Boolean(data?.unread) && <i className="bell-dot" />}
    </button>
    {open && <section id="bildirimler" className="notification-popover" aria-label="Bildirimler">
      <div className="notification-header">
        <h2>Bildirimler{Boolean(data?.unread) && <span>{data?.unread}</span>}</h2>
        {Boolean(data?.unread) && <button className="link-button" type="button" onClick={() => markRead()}>Tümünü okundu yap</button>}
      </div>
      <Alert message={issue || error} />
      <div className="notification-list">
        {data?.items.length ? data.items.map(item => {
          const Icon = item.kind === 'confirmed' ? Check : item.kind === 'requested' ? Clock3 : CalendarDays
          return <button type="button" className={`notification-row${item.readAt ? '' : ' unread'}`} key={item.id}
            onClick={() => {
              if (!item.readAt) void markRead(item.id)
              setOpen(false)
              openAppointment(item.appointmentId)
            }}>
            <span className={`tile-icon ${item.kind === 'requested' ? 'peach' : 'mint'}`}><Icon size={16} /></span>
            <span className="notification-text"><strong>{notificationLabels[item.kind]}</strong>
              <small>{item.customerName} · {item.serviceName}</small>
              <small>{formatDate(localDate(zone, item.startsAt), { day: 'numeric', month: 'short' })} · {clock(item.startsAt, zone)}</small></span>
            {!item.readAt && <i className="unread-dot" />}
          </button>
        }) : <p className="notification-empty">{data ? 'Henüz bildirim yok.' : error ? 'Bildirimler gösterilemiyor.' : 'Yükleniyor…'}</p>}
      </div>
    </section>}
  </div>
}
