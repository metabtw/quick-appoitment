import { useEffect, useId, useState } from 'react'
import type { FormEvent } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { ArrowRight, Eye, EyeOff, MoveUpRight } from 'lucide-react'
import { api, errorMessage, useRemote } from './api'
import { Alert, Button, Field, IconButton, Logo } from './ui'

export function AuthPage({ mode }: { mode: 'login' | 'register' }) {
  const register = mode === 'register'
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const passwordId = useId()
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const { data: session } = useRemote<{ demoEnabled: boolean }>('/auth/session')
  const title = register ? 'İşletme hesabı oluştur' : 'Hoş geldin'
  const requestedNext = params.get('sonra')
  const next = !register && requestedNext?.startsWith('/panel/') ? requestedNext : '/'
  const otherPath = register ? '/giris' : '/kayit'

  useEffect(() => {
    document.title = `${register ? 'Kayıt ol' : 'Giriş yap'} · Vakit`
    setError('')
    setShowPassword(false)
  }, [register])

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = Object.fromEntries(new FormData(event.currentTarget))
    setBusy(true)
    setError('')
    try {
      await api(`/auth/${mode}`, { method: 'POST', body: form })
      navigate(next, { replace: true })
    } catch (failure) {
      setError(errorMessage(failure))
    } finally {
      setBusy(false)
    }
  }

  async function openDemo() {
    setBusy(true)
    setError('')
    try {
      await api('/auth/demo', { method: 'POST', body: {} })
      navigate('/', { replace: true })
    } catch (failure) {
      setError(errorMessage(failure))
    } finally {
      setBusy(false)
    }
  }

  return <main className="auth-layout">
    <section className="auth-main">
      <Link to={session?.demoEnabled ? '/' : '/giris'} className="auth-brand" aria-label="Vakit"><Logo /></Link>
      <div className="auth-form-wrap">
        <h1>{title}</h1>
        <p>{register ? 'Hizmetlerini, ekibini ve randevu sayfanı tek yerden yönet.' : 'Randevularını yönetmek için işletme hesabına giriş yap.'}</p>
        <form className="form-stack" onSubmit={submit} key={mode}>
          {register && <>
            <Field label="Adın ve soyadın"><input name="name" autoComplete="name" placeholder="Elif Aydın" required minLength={2} maxLength={80} /></Field>
            <Field label="İşletme adı"><input name="businessName" autoComplete="organization" placeholder="Luna Studio" required minLength={2} maxLength={80} /></Field>
          </>}
          <Field label="E-posta"><input type="email" name="email" autoComplete="email" placeholder="ornek@isletme.com" required maxLength={254} /></Field>
          <div className="field">
            <label className="field-name" htmlFor={passwordId}>Parola</label>
            <span className="password-input">
              <input id={passwordId} aria-describedby={register ? `${passwordId}-hint` : undefined} type={showPassword ? 'text' : 'password'} name="password" autoComplete={register ? 'new-password' : 'current-password'} required minLength={register ? 8 : 1} maxLength={128} />
              <IconButton label={showPassword ? 'Parolayı gizle' : 'Parolayı göster'} onClick={() => setShowPassword(value => !value)}>
                {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
              </IconButton>
            </span>
            {register && <small id={`${passwordId}-hint`}>En az 8 karakter.</small>}
          </div>
          <Alert message={error} />
          <Button type="submit" disabled={busy}>{register ? 'Hesap oluştur' : 'Giriş yap'} <ArrowRight size={17} /></Button>
        </form>
        <p className="auth-switch">{register ? 'Zaten bir hesabın var mı?' : 'İşletme hesabın yok mu?'} <Link to={otherPath}>{register ? 'Giriş yap' : 'Kayıt ol'}</Link></p>
        {session?.demoEnabled && <Button className="demo-action" variant="secondary" onClick={openDemo} disabled={busy}>
          Demoyu aç <MoveUpRight size={15} />
        </Button>}
      </div>
    </section>
    <aside className="auth-image">
      <img src="/studio.webp" alt="" />
    </aside>
  </main>
}
