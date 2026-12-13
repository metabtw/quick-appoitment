import { useEffect, useId, useRef, useState } from 'react'
import type { ButtonHTMLAttributes, ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { AlertCircle, Check, Clock3, LoaderCircle, X } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import QRCode from 'qrcode'
import type { AppointmentStatus } from '../../shared/contracts.js'
import { initials } from './format'

export function Logo({ subtle = false }: { subtle?: boolean }) {
  return <span className={`brand${subtle ? ' brand-small' : ''}`}>
    <span className="brand-mark"><Clock3 size={21} strokeWidth={2.25} /></span>
    <span>vakit<span className="brand-period">.</span></span>
  </span>
}

export function Button({ variant = 'primary', className = '', type = 'button', ...props }:
ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'secondary' | 'ghost' | 'danger' }) {
  return <button className={`button button-${variant} ${className}`} type={type} {...props} />
}

export function IconButton({ label, children, className = '', ...props }:
ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return <Button variant="ghost" className={`icon-button ${className}`} aria-label={label} title={label} {...props}>{children}</Button>
}

export function Loading({ label = 'Yükleniyor…' }: { label?: string }) {
  return <div className="loading" role="status"><LoaderCircle size={20} className="spin" />{label}</div>
}

export function Alert({ message }: { message?: string | null }) {
  if (!message) return null
  return <div className="alert" role="alert"><AlertCircle size={18} />{message}</div>
}

export function Empty({ icon: Icon, title, description, action }: {
  icon: LucideIcon
  title: string
  description?: string
  action?: ReactNode
}) {
  return <div className="empty">
    <span className="tile-icon mint"><Icon size={23} /></span>
    <h3>{title}</h3>
    {description && <p>{description}</p>}
    {action}
  </div>
}

export function PageHeading({ title, description, action }: {
  title: string
  description: string
  action?: ReactNode
}) {
  return <div className="page-heading">
    <div><h1>{title}</h1><p>{description}</p></div>
    {action && <div className="page-action">{action}</div>}
  </div>
}

export function Avatar({ name, color = 0, size = '' }: { name: string; color?: number; size?: 'small' | 'large' | '' }) {
  return <span className={`avatar palette-${color % 6} ${size && `avatar-${size}`}`} aria-hidden="true">{initials(name)}</span>
}

const statusText = { confirmed: 'Onaylandı', pending: 'Onay bekliyor', cancelled: 'İptal edildi' }

export function Status({ value }: { value: AppointmentStatus }) {
  return <span className={`status status-${value}`}><i />{statusText[value]}</span>
}

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return <label className="field">
    <span className="field-name">{label}</span>
    {children}
    {hint && <small>{hint}</small>}
  </label>
}

export function Toggle({ checked, onChange, label, description, disabled }: {
  checked: boolean
  onChange: (next: boolean) => void
  label: string
  description?: string
  disabled?: boolean
}) {
  return <label className={`toggle-row${disabled ? ' toggle-disabled' : ''}`}>
    <span><strong>{label}</strong>{description && <small>{description}</small>}</span>
    <input type="checkbox" role="switch" checked={checked} onChange={event => onChange(event.target.checked)} disabled={disabled} />
    <span className="switch" aria-hidden="true" />
  </label>
}

export function Dialog({ title, description, onClose, children, wide = false }: {
  title: string
  description?: string
  onClose: () => void
  children: ReactNode
  wide?: boolean
}) {
  const node = useRef<HTMLDialogElement>(null)
  const headingId = useId()
  useEffect(() => {
    const dialog = node.current
    dialog?.showModal()
    return () => dialog?.close()
  }, [])
  return createPortal(<dialog
    className={`dialog${wide ? ' dialog-wide' : ''}`}
    ref={node}
    aria-labelledby={headingId}
    onCancel={event => { event.preventDefault(); onClose() }}
    onClick={event => { if (event.target === event.currentTarget) onClose() }}
  >
    <div className="dialog-body">
      <div className="dialog-heading">
        <div><h2 id={headingId}>{title}</h2>{description && <p>{description}</p>}</div>
        <IconButton label="Kapat" onClick={onClose} autoFocus><X size={20} /></IconButton>
      </div>
      {children}
    </div>
  </dialog>, document.body)
}

export function useQr(value: string) {
  const [image, setImage] = useState<{ value: string; url: string }>()
  useEffect(() => {
    let active = true
    QRCode.toDataURL(value, { width: 640, margin: 4, errorCorrectionLevel: 'M', color: {
      dark: '#132c25ff', light: '#ffffffff',
    } }).then(url => {
      if (active) setImage({ value, url })
    }).catch(() => undefined)
    return () => { active = false }
  }, [value])
  return image?.value === value ? image.url : undefined
}

export async function copyText(value: string) {
  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(value)
    return
  }
  const input = document.createElement('textarea')
  input.value = value
  input.className = 'clipboard-fallback'
  document.body.appendChild(input)
  try {
    input.select()
    if (!document.execCommand('copy')) throw new Error('copy_failed')
  } finally {
    input.remove()
  }
}

export function Toast({ message, onClose }: { message: string; onClose: () => void }) {
  return <div className="toast" role="status">
    <span className="toast-mark"><Check size={16} /></span>{message}<IconButton label="Bildirimi kapat" onClick={onClose}><X size={17} /></IconButton>
  </div>
}
