import { resolve } from 'node:path'
import express from 'express'
import { createApplication, reportError } from './app.js'
import { openDatabase } from './db.js'
import { mailFromEnvironment, startEmailWorker } from './mail.js'
import { purgeExpiredSessions } from './workspace.js'

const env = process.env
const dev = process.argv.includes('--dev')
const port = Number(env.PORT ?? 3000)
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('PORT geçersiz.')
const trustProxy = Number(env.TRUST_PROXY ?? 0)
if (!Number.isInteger(trustProxy) || trustProxy < 0) throw new Error('TRUST_PROXY geçersiz.')

const configuredOrigin = env.APP_ORIGIN ? new URL(env.APP_ORIGIN) : null
if (configuredOrigin && (
  !['https:', 'http:'].includes(configuredOrigin.protocol) || configuredOrigin.username || configuredOrigin.password ||
  configuredOrigin.pathname !== '/' || configuredOrigin.search || configuredOrigin.hash
)) {
  throw new Error('APP_ORIGIN, uygulamanın kök HTTP(S) adresi olmalı.')
}
const publicOrigin = configuredOrigin?.origin ?? null
const db = openDatabase(env.DATABASE_PATH || './data/vakit.sqlite')
const mail = mailFromEnvironment(env)

purgeExpiredSessions(db)
setInterval(() => {
  try {
    purgeExpiredSessions(db)
  } catch {
    console.error('Süresi dolan oturumlar temizlenemedi.')
  }
}, 60 * 60_000).unref()

if (mail) startEmailWorker(db, { ...mail, origin: publicOrigin })

const app = createApplication(db, {
  development: dev,
  demo: env.DEMO_MODE === undefined ? dev : env.DEMO_MODE === '1',
  publicOrigin,
  trustProxy,
  allowsEmail: mail?.allows,
})

app.use('/randevu', (_req, res, next) => {
  res.set({ 'X-Robots-Tag': 'noindex', 'Cache-Control': 'no-store' })
  next()
})
if (dev) {
  const { createServer } = await import('vite')
  const vite = await createServer({ configFile: resolve('vite.config.ts'), server: { middlewareMode: true }, appType: 'spa' })
  app.use(vite.middlewares)
} else {
  const web = resolve('dist/web')
  app.use('/assets', express.static(resolve(web, 'assets'), { immutable: true, maxAge: '1y' }))
  app.use('/assets', (_req, res) => { res.sendStatus(404) })
  app.use(express.static(web, { index: false }))
  app.get(/.*/, (req, res, next) => {
    if (!req.accepts('html')) return next()
    res.sendFile(resolve(web, 'index.html'))
  })
}
app.use(reportError)

const server = app.listen(port, '0.0.0.0', () => {
  console.log(`Vakit ${port} numaralı bağlantı noktasında çalışıyor.`)
})
server.on('error', error => {
  console.error(error.message)
  process.exitCode = 1
  db.close()
})
