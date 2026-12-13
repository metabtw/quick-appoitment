import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import type { SQLInputValue } from 'node:sqlite'

export function openDatabase(path: string) {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true, mode: 0o700 })
  const db = new DatabaseSync(path)
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;')
  db.exec(`
    CREATE TABLE IF NOT EXISTS accounts (
      id INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT UNIQUE,
      passwordHash TEXT,
      demo INTEGER NOT NULL DEFAULT 0,
      createdAt INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sessions (
      tokenHash TEXT PRIMARY KEY,
      accountId INTEGER NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
      expiresAt INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS businesses (
      id INTEGER PRIMARY KEY,
      ownerId INTEGER NOT NULL UNIQUE REFERENCES accounts(id) ON DELETE CASCADE,
      slug TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT '',
      description TEXT NOT NULL DEFAULT '',
      address TEXT NOT NULL DEFAULT '',
      timezone TEXT NOT NULL DEFAULT 'Europe/Istanbul',
      hours TEXT NOT NULL,
      slotStep INTEGER NOT NULL DEFAULT 15,
      advanceDays INTEGER NOT NULL DEFAULT 60,
      minNotice INTEGER NOT NULL DEFAULT 15,
      autoConfirm INTEGER NOT NULL DEFAULT 1,
      bookingOpen INTEGER NOT NULL DEFAULT 1,
      emailNotifications INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS services (
      id INTEGER PRIMARY KEY,
      businessId INTEGER NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      duration INTEGER NOT NULL CHECK (duration > 0),
      buffer INTEGER NOT NULL DEFAULT 0 CHECK (buffer >= 0),
      price INTEGER CHECK (price >= 0),
      active INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS staff (
      id INTEGER PRIMARY KEY,
      businessId INTEGER NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT '',
      color INTEGER NOT NULL DEFAULT 0,
      hours TEXT,
      active INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS staff_services (
      serviceId INTEGER NOT NULL REFERENCES services(id) ON DELETE CASCADE,
      staffId INTEGER NOT NULL REFERENCES staff(id) ON DELETE CASCADE,
      PRIMARY KEY (serviceId, staffId)
    );

    CREATE TABLE IF NOT EXISTS closures (
      id INTEGER PRIMARY KEY,
      businessId INTEGER NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
      date TEXT NOT NULL,
      reason TEXT NOT NULL DEFAULT '',
      UNIQUE (businessId, date)
    );

    CREATE TABLE IF NOT EXISTS appointments (
      id INTEGER PRIMARY KEY,
      businessId INTEGER NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
      serviceId INTEGER NOT NULL REFERENCES services(id),
      staffId INTEGER NOT NULL REFERENCES staff(id),
      tokenHash TEXT NOT NULL UNIQUE,
      serviceName TEXT NOT NULL,
      staffName TEXT NOT NULL,
      staffColor INTEGER NOT NULL,
      price INTEGER,
      startsAt INTEGER NOT NULL,
      endsAt INTEGER NOT NULL,
      busyUntil INTEGER NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('pending', 'confirmed', 'cancelled')),
      customerName TEXT NOT NULL,
      customerPhone TEXT NOT NULL,
      customerEmail TEXT NOT NULL,
      notes TEXT NOT NULL,
      createdAt INTEGER NOT NULL,
      CHECK (startsAt < endsAt AND endsAt <= busyUntil)
    );

    CREATE INDEX IF NOT EXISTS appointments_by_date ON appointments(businessId, startsAt);
    CREATE INDEX IF NOT EXISTS appointments_by_staff ON appointments(businessId, staffId, startsAt)
      WHERE status IN ('pending', 'confirmed');

    CREATE TABLE IF NOT EXISTS notifications (
      id INTEGER PRIMARY KEY,
      businessId INTEGER NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
      appointmentId INTEGER NOT NULL REFERENCES appointments(id) ON DELETE CASCADE,
      kind TEXT NOT NULL CHECK (kind IN ('requested', 'confirmed', 'cancelled')),
      createdAt INTEGER NOT NULL,
      readAt INTEGER,
      UNIQUE (appointmentId, kind)
    );

    CREATE INDEX IF NOT EXISTS notifications_by_business ON notifications(businessId, createdAt DESC);

    CREATE TABLE IF NOT EXISTS email_jobs (
      id INTEGER PRIMARY KEY,
      notificationId INTEGER NOT NULL UNIQUE REFERENCES notifications(id) ON DELETE CASCADE,
      recipient TEXT NOT NULL,
      attempts INTEGER NOT NULL DEFAULT 0,
      retryAt INTEGER NOT NULL,
      sentAt INTEGER,
      lastError TEXT
    );

    CREATE INDEX IF NOT EXISTS email_jobs_due ON email_jobs(retryAt) WHERE sentAt IS NULL;
    CREATE INDEX IF NOT EXISTS sessions_expiration ON sessions(expiresAt);
  `)
  return db
}

export function one<T>(db: DatabaseSync, sql: string, ...args: SQLInputValue[]): T | undefined {
  return db.prepare(sql).get(...args) as T | undefined
}

export function rows<T>(db: DatabaseSync, sql: string, ...args: SQLInputValue[]): T[] {
  return db.prepare(sql).all(...args) as T[]
}

export function transaction<T>(db: DatabaseSync, work: () => T): T {
  if (db.isTransaction) return work()
  db.exec('BEGIN IMMEDIATE')
  try {
    const result = work()
    db.exec('COMMIT')
    return result
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  }
}
