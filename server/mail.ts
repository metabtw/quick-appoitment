import type { DatabaseSync } from 'node:sqlite'
import { DateTime } from 'luxon'
import nodemailer from 'nodemailer'
import type { SendMailOptions } from 'nodemailer'
import { one, transaction } from './db.js'

export type SendMail = (message: SendMailOptions) => Promise<unknown>

export function mailFromEnvironment(env: NodeJS.ProcessEnv) {
  const recipients = new Set(env.SMTP_RECIPIENTS?.split(',').map(email => email.trim().toLowerCase()).filter(Boolean))
  if (!env.SMTP_HOST || !env.SMTP_FROM || !recipients.size) return null
  if (Boolean(env.SMTP_USER) !== Boolean(env.SMTP_PASS)) {
    throw new Error('SMTP_USER ve SMTP_PASS birlikte ayarlanmalı.')
  }
  const port = Number(env.SMTP_PORT ?? 587)
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('SMTP_PORT geçersiz.')
  const secure = env.SMTP_SECURE ? env.SMTP_SECURE === '1' : port === 465
  const client = nodemailer.createTransport({
    host: env.SMTP_HOST,
    port,
    secure,
    requireTLS: !secure && Boolean(env.SMTP_USER),
    disableFileAccess: true,
    disableUrlAccess: true,
    auth: env.SMTP_USER && env.SMTP_PASS ? { user: env.SMTP_USER, pass: env.SMTP_PASS } : undefined,
    connectionTimeout: 20_000,
    greetingTimeout: 15_000,
    socketTimeout: 30_000,
  })
  return {
    from: env.SMTP_FROM,
    allows: (email: string) => recipients.has(email.toLowerCase()),
    send: (message: SendMailOptions) => client.sendMail(message),
  }
}

interface EmailJob {
  id: number
  recipient: string
  attempts: number
  appointmentId: number
  status: string
  businessName: string
  timezone: string
  serviceName: string
  staffName: string
  startsAt: number
}

const maxAttempts = 8
const lease = 120_000

export async function deliverNextEmail(db: DatabaseSync, config: {
  from: string
  send: SendMail
  allows: (email: string) => boolean
  origin: string | null
}, now = Date.now()) {
  const job = transaction(db, () => {
    const item = one<EmailJob>(db, `
      SELECT j.id, j.recipient, j.attempts, a.id appointmentId, a.status, b.name businessName, b.timezone,
        a.serviceName, a.staffName, a.startsAt
      FROM email_jobs j JOIN notifications n ON n.id = j.notificationId
      JOIN appointments a ON a.id = n.appointmentId JOIN businesses b ON b.id = n.businessId
      WHERE j.sentAt IS NULL AND j.retryAt <= ? AND j.attempts < ? ORDER BY j.retryAt, j.id LIMIT 1
    `, now, maxAttempts)
    if (item) db.prepare('UPDATE email_jobs SET retryAt = ? WHERE id = ?').run(now + lease, item.id)
    return item
  })
  if (!job) return false
  if (job.status === 'cancelled' || !config.allows(job.recipient)) {
    db.prepare('UPDATE email_jobs SET attempts = ?, lastError = ? WHERE id = ?')
      .run(maxAttempts, job.status === 'cancelled' ? 'appointment_cancelled' : 'recipient_disabled', job.id)
    return true
  }
  const date = DateTime.fromMillis(job.startsAt, { zone: job.timezone }).setLocale('tr').toLocaleString(DateTime.DATETIME_MED)
  const link = config.origin ? `\nPanel: ${config.origin}/panel/randevular?randevu=${job.appointmentId}\n` : ''
  try {
    await config.send({
      from: config.from,
      to: job.recipient,
      subject: `Randevu onaylandı · ${job.businessName}`,
      text: `Yeni bir randevu onaylandı.\n\nHizmet: ${job.serviceName}\nÇalışan: ${job.staffName}\nTarih: ${date} (${job.timezone})\n${link}`,
    })
    db.prepare('UPDATE email_jobs SET sentAt = ?, lastError = NULL WHERE id = ?').run(Date.now(), job.id)
  } catch {
    const retryDelay = 60_000 * 2 ** job.attempts
    db.prepare("UPDATE email_jobs SET attempts = attempts + 1, retryAt = ?, lastError = 'smtp_error' WHERE id = ?")
      .run(Date.now() + retryDelay, job.id)
  }
  return true
}

export function startEmailWorker(db: DatabaseSync, config: Parameters<typeof deliverNextEmail>[1]) {
  let running = false
  const timer = setInterval(async () => {
    if (running) return
    running = true
    try {
      for (let index = 0; index < 8; index++) {
        if (!await deliverNextEmail(db, config)) break
      }
    } catch {
      console.error('E-posta kuyruğu işlenemedi.')
    } finally {
      running = false
    }
  }, 5000)
  timer.unref()
}
