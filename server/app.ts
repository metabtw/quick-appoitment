import type { DatabaseSync } from 'node:sqlite'
import express, { Router } from 'express'
import type { ErrorRequestHandler, Request, RequestHandler, Response } from 'express'
import { rateLimit } from 'express-rate-limit'
import helmet from 'helmet'
import type { Account, Workspace } from '../shared/contracts.js'
import {
  appointmentById, availability, book, cancelByToken, customerCatalog, dashboard, getReceipt, listAppointments,
  notifications, readNotifications, setAppointmentStatus,
} from './bookings.js'
import { one } from './db.js'
import { createDemo } from './demo.js'
import { ApiError } from './errors.js'
import {
  addClosure, businessForOwner, createSession, createWorkspace, getClosures, getServices, getStaff, loginAccount,
  passwordHash, publicBusinessBySlug, readSession, removeClosure, revokeSession, saveService, saveStaff, updateBusiness,
  updateHours,
} from './workspace.js'
import {
  appointmentQuery, bookingSchema, businessSchema, closureSchema, hours, id, loginSchema, parse, registerSchema,
  serviceSchema, slotQuery, staffSchema, statusSchema,
} from './validation.js'

interface AppOptions {
  demo?: boolean
  development?: boolean
  publicOrigin?: string | null
  trustProxy?: number
  allowsEmail?: (email: string) => boolean
}

const cookieName = 'vakit_session'

function sessionToken(req: Request) {
  return req.headers.cookie?.match(/(?:^|;\s*)vakit_session=([A-Za-z0-9_-]{43})(?:;|$)/)?.[1]
}

export const reportError: ErrorRequestHandler = (error, _req, res, next) => {
  if (res.headersSent) return next(error)
  if (error instanceof ApiError) {
    res.status(error.status).json({ error: error.message, code: error.code })
  } else if (error?.type === 'entity.too.large') {
    res.status(413).json({ error: 'İstek çok büyük.' })
  } else if (error?.status === 400 && (error instanceof SyntaxError || error instanceof URIError)) {
    res.status(400).json({ error: 'İstek okunamadı.' })
  } else {
    console.error('İstek işlenemedi.', error?.code ?? error?.name ?? 'Error')
    res.status(500).json({ error: 'Bir sorun oluştu. Lütfen tekrar dene.' })
  }
}

export function createApplication(db: DatabaseSync, options: AppOptions = {}) {
  const { demo = false, development = false, publicOrigin = null, trustProxy = 0, allowsEmail = () => false } = options
  const app = express()
  app.disable('x-powered-by')
  if (trustProxy > 0) app.set('trust proxy', trustProxy)
  app.use(helmet({
    contentSecurityPolicy: development ? false : { directives: { upgradeInsecureRequests: null } },
    strictTransportSecurity: publicOrigin?.startsWith('https:') ? undefined : false,
    referrerPolicy: { policy: 'no-referrer' },
  }))

  const api = Router()
  const panel = Router()

  function limited(max: number, windowMs: number) {
    return rateLimit({
      limit: max, windowMs, standardHeaders: 'draft-8', legacyHeaders: false,
      message: { error: 'Çok fazla istek gönderdin. Biraz sonra tekrar dene.' },
    })
  }

  const authLimit = limited(20, 15 * 60_000)
  const demoLimit = limited(12, 15 * 60_000)
  const bookingLimit = limited(30, 15 * 60_000)
  const readPublicLimit = limited(180, 60_000)

  api.use((req, res, next) => {
    res.set('Cache-Control', 'no-store')
    if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
      const forwardedHost = trustProxy ? req.get('x-forwarded-host')?.split(',')[0]?.trim() : null
      const host = forwardedHost || req.get('host')
      const origin = publicOrigin ?? `${req.protocol}://${host}`
      if (req.get('origin') && req.get('origin') !== origin) {
        throw new ApiError(403, 'İstek bu adres üzerinden gönderilemez.')
      }
      if (req.get('sec-fetch-site') === 'cross-site') throw new ApiError(403, 'Bu istek başka bir siteden geldi.')
      if (req.method !== 'DELETE' && !req.is('application/json')) {
        throw new ApiError(415, 'İstek JSON olmalı.')
      }
    }
    next()
  })
  api.use(express.json({ limit: '32kb' }))

  function cookieOptions(req: Request) {
    return {
      httpOnly: true,
      sameSite: 'lax' as const,
      secure: req.secure || Boolean(publicOrigin?.startsWith('https:')),
      path: '/',
    }
  }

  function startSession(req: Request, res: Response, account: Account) {
    revokeSession(db, sessionToken(req))
    const { token, age } = createSession(db, account)
    res.cookie(cookieName, token, { ...cookieOptions(req), maxAge: age })
  }

  function emailForBusiness(businessId: number) {
    const email = one<{ email: string | null }>(db, `
      SELECT a.email FROM accounts a JOIN businesses b ON b.ownerId = a.id WHERE b.id = ?
    `, businessId)?.email
    return email && allowsEmail(email) ? email : null
  }

  api.get('/health', (_req, res) => {
    res.json({ status: 'ok' })
  })

  api.get('/auth/session', (req, res) => {
    res.json({ account: readSession(db, sessionToken(req)), demoEnabled: demo })
  })

  api.post('/auth/register', authLimit, async (req, res) => {
    const { name, email, password, businessName } = parse(registerSchema, req.body)
    const { account } = createWorkspace(db, { name, email, businessName, passwordHash: await passwordHash(password) })
    startSession(req, res, account)
    res.status(201).json({ account })
  })

  api.post('/auth/login', authLimit, async (req, res) => {
    const { email, password } = parse(loginSchema, req.body)
    const account = await loginAccount(db, email, password)
    startSession(req, res, account)
    res.json({ account })
  })

  api.post('/auth/logout', (req, res) => {
    revokeSession(db, sessionToken(req))
    res.clearCookie(cookieName, cookieOptions(req)).status(204).end()
  })

  api.post('/auth/demo', demoLimit, (req, res) => {
    if (!demo) throw new ApiError(404, 'Demo çalışma alanı kapalı.')
    const existing = readSession(db, sessionToken(req))
    if (existing) return res.json({ account: existing })
    const account = createDemo(db)
    startSession(req, res, account)
    res.status(201).json({ account })
  })

  api.get('/public/:slug', readPublicLimit, (req, res) => {
    const { business, demo } = publicBusinessBySlug(db, req.params.slug)
    res.json(customerCatalog(db, business, demo))
  })

  api.get('/public/:slug/slots', readPublicLimit, (req, res) => {
    const { business } = publicBusinessBySlug(db, req.params.slug)
    res.json(availability(db, business, parse(slotQuery, req.query)))
  })

  api.post('/public/:slug/appointments', bookingLimit, (req, res) => {
    const { business } = publicBusinessBySlug(db, req.params.slug)
    const data = book(db, business.id, parse(bookingSchema, req.body), { emailRecipient: emailForBusiness(business.id) })
    res.status(201).json(data)
  })

  api.get('/receipts/:token', readPublicLimit, (req, res) => {
    res.set('X-Robots-Tag', 'noindex').json(getReceipt(db, req.params.token))
  })

  api.post('/receipts/:token/cancel', bookingLimit, (req, res) => {
    res.set('X-Robots-Tag', 'noindex').json(cancelByToken(db, req.params.token))
  })

  const protectPanel: RequestHandler = (req, res, next) => {
    const account = readSession(db, sessionToken(req))
    if (!account) throw new ApiError(401, 'Devam etmek için giriş yap.')
    res.locals.account = account
    res.locals.business = businessForOwner(db, account.id)
    next()
  }
  panel.use(protectPanel)

  panel.get('/workspace', (_req, res) => {
    const { account, business } = res.locals
    res.json({
      account, business, publicOrigin,
      services: getServices(db, business.id),
      staff: getStaff(db, business.id),
      closures: getClosures(db, business.id),
      emailAvailable: emailForBusiness(business.id) !== null,
    } satisfies Workspace)
  })

  panel.get('/dashboard', (_req, res) => {
    res.json(dashboard(db, res.locals.business))
  })

  panel.put('/business', (req, res) => {
    const businessId = res.locals.business.id
    const input = parse(businessSchema, req.body)
    updateBusiness(db, businessId, { ...input, emailNotifications: input.emailNotifications && emailForBusiness(businessId) !== null })
    res.status(204).end()
  })

  panel.put('/hours', (req, res) => {
    updateHours(db, res.locals.business.id, parse(hours, req.body))
    res.status(204).end()
  })

  panel.post('/closures', (req, res) => {
    const input = parse(closureSchema, req.body)
    addClosure(db, res.locals.business.id, input.date, input.reason)
    res.status(201).end()
  })

  panel.delete('/closures/:id', (req, res) => {
    removeClosure(db, res.locals.business.id, parse(id, req.params.id))
    res.status(204).end()
  })

  panel.post('/services', (req, res) => {
    const serviceId = saveService(db, res.locals.business.id, parse(serviceSchema, req.body))
    res.status(201).json({ id: serviceId })
  })

  panel.put('/services/:id', (req, res) => {
    saveService(db, res.locals.business.id, parse(serviceSchema, req.body), parse(id, req.params.id))
    res.status(204).end()
  })

  panel.post('/staff', (req, res) => {
    const staffId = saveStaff(db, res.locals.business.id, parse(staffSchema, req.body))
    res.status(201).json({ id: staffId })
  })

  panel.put('/staff/:id', (req, res) => {
    saveStaff(db, res.locals.business.id, parse(staffSchema, req.body), parse(id, req.params.id))
    res.status(204).end()
  })

  panel.get('/slots', (req, res) => {
    res.json(availability(db, res.locals.business, { ...parse(slotQuery, req.query), internal: true }))
  })

  panel.get('/appointments', (req, res) => {
    res.json(listAppointments(db, res.locals.business, parse(appointmentQuery, req.query)))
  })

  panel.post('/appointments', (req, res) => {
    const businessId = res.locals.business.id
    res.status(201).json(book(db, businessId, parse(bookingSchema, req.body), {
      internal: true, emailRecipient: emailForBusiness(businessId),
    }))
  })

  panel.get('/appointments/:id', (req, res) => {
    res.json(appointmentById(db, res.locals.business.id, parse(id, req.params.id)))
  })

  panel.patch('/appointments/:id', (req, res) => {
    const appointmentId = parse(id, req.params.id)
    const { status } = parse(statusSchema, req.body)
    const businessId = res.locals.business.id
    res.json(setAppointmentStatus(db, businessId, appointmentId, status, emailForBusiness(businessId)))
  })

  panel.get('/notifications', (_req, res) => {
    res.json(notifications(db, res.locals.business.id))
  })

  panel.post('/notifications/read', (req, res) => {
    readNotifications(db, res.locals.business.id, req.body?.id === undefined ? undefined : parse(id, req.body.id))
    res.status(204).end()
  })

  api.use('/panel', panel)
  api.use((_req, res) => res.status(404).json({ error: 'Bu adres bulunamadı.' }))
  app.use('/api', api)
  app.use(reportError)
  return app
}
