import type { DatabaseSync } from 'node:sqlite'
import { DateTime } from 'luxon'
import { transaction } from './db.js'
import { createWorkspace, getStaff, saveService, saveStaff, tokenHash, tokenSecret, updateHours } from './workspace.js'

export function createDemo(db: DatabaseSync) {
  return transaction(db, () => {
    const { account, businessId } = createWorkspace(db, {
      name: 'Elif Aydın', email: null, passwordHash: null, businessName: 'Luna Studio', demo: true,
    })
    const today = DateTime.now().setZone('Europe/Istanbul').startOf('day')
    const studioHours = {
      1: [{ start: '09:00', end: '19:00' }],
      2: [{ start: '09:00', end: '19:00' }],
      3: [{ start: '09:00', end: '19:00' }],
      4: [{ start: '09:00', end: '19:00' }],
      5: [{ start: '09:00', end: '19:00' }],
      6: [{ start: '09:00', end: '19:00' }],
      7: [{ start: '10:00', end: '17:00' }],
    }
    updateHours(db, businessId, studioHours)
    db.prepare('UPDATE businesses SET category = ?, description = ?, address = ?, autoConfirm = 0 WHERE id = ?').run(
      'Saç ve güzellik stüdyosu',
      'Kadıköy’de saç, bakım ve sana iyi gelen küçük molalar için bir stüdyo.',
      'Moda, Kadıköy · İstanbul',
      businessId,
    )
    const ownerId = getStaff(db, businessId)[0].id
    saveStaff(db, businessId, { name: 'Elif Aydın', role: 'Saç stilisti', color: 0, active: true, hours: null }, ownerId)
    const denizId = saveStaff(db, businessId, { name: 'Deniz Kaya', role: 'Renk uzmanı', color: 1, active: true, hours: null })
    const selinId = saveStaff(db, businessId, { name: 'Selin Demir', role: 'Bakım uzmanı', color: 2, active: true, hours: null })
    const cutId = saveService(db, businessId, {
      name: 'Saç Kesimi', description: 'Danışma, kesim ve günlük şekillendirme.',
      duration: 45, buffer: 0, price: 85000, active: true, staffIds: [ownerId, denizId],
    })
    const dyeId = saveService(db, businessId, {
      name: 'Saç Boyama', description: 'Kişiye özel ton seçimi ve tek renk uygulama.',
      duration: 90, buffer: 15, price: 190000, active: true, staffIds: [denizId],
    })
    const careId = saveService(db, businessId, {
      name: 'Saç Bakımı', description: 'Saç tipine uygun nem ve onarım bakımı.',
      duration: 30, buffer: 0, price: 65000, active: true, staffIds: [ownerId, selinId],
    })
    const blowId = saveService(db, businessId, {
      name: 'Fön ve Şekillendirme', description: 'Yıkama ve seçtiğin stile uygun fön.',
      duration: 30, buffer: 0, price: 45000, active: true, staffIds: [ownerId, selinId],
    })
    const services = {
      cut: { id: cutId, name: 'Saç Kesimi', duration: 45, buffer: 0, price: 85000 },
      dye: { id: dyeId, name: 'Saç Boyama', duration: 90, buffer: 15, price: 190000 },
      care: { id: careId, name: 'Saç Bakımı', duration: 30, buffer: 0, price: 65000 },
      blow: { id: blowId, name: 'Fön ve Şekillendirme', duration: 30, buffer: 0, price: 45000 },
    }
    const staff = {
      elif: { id: ownerId, name: 'Elif Aydın', color: 0 },
      deniz: { id: denizId, name: 'Deniz Kaya', color: 1 },
      selin: { id: selinId, name: 'Selin Demir', color: 2 },
    }
    const examples = [
      { day: 0, hour: 10, minute: 0, name: 'Ayşe Yılmaz', service: 'cut', employee: 'elif', status: 'confirmed' },
      { day: 0, hour: 11, minute: 30, name: 'Merve Çelik', service: 'dye', employee: 'deniz', status: 'confirmed' },
      { day: 0, hour: 13, minute: 0, name: 'Zeynep Arslan', service: 'care', employee: 'selin', status: 'confirmed' },
      { day: 0, hour: 14, minute: 30, name: 'Ece Aksoy', service: 'blow', employee: 'elif', status: 'confirmed' },
      { day: 0, hour: 16, minute: 0, name: 'Sude Öztürk', service: 'cut', employee: 'deniz', status: 'cancelled' },
      { day: 1, hour: 11, minute: 0, name: 'Defne Acar', service: 'care', employee: 'selin', status: 'pending' },
      { day: 1, hour: 13, minute: 30, name: 'Duru Korkmaz', service: 'cut', employee: 'elif', status: 'confirmed' },
      { day: 2, hour: 11, minute: 0, name: 'Melis Can', service: 'dye', employee: 'deniz', status: 'pending' },
      { day: 2, hour: 15, minute: 30, name: 'Aslı Kaplan', service: 'care', employee: 'selin', status: 'confirmed' },
      { day: 4, hour: 11, minute: 30, name: 'Ceren Şahin', service: 'blow', employee: 'elif', status: 'confirmed' },
      { day: 5, hour: 14, minute: 0, name: 'Mina Yıldız', service: 'cut', employee: 'deniz', status: 'confirmed' },
    ] as const
    const insert = db.prepare(`
      INSERT INTO appointments (businessId, serviceId, staffId, tokenHash, serviceName, staffName, staffColor, price,
        startsAt, endsAt, busyUntil, status, customerName, customerPhone, customerEmail, notes, createdAt)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '', '', ?)
    `)
    const notification = db.prepare(`
      INSERT INTO notifications (businessId, appointmentId, kind, createdAt)
      VALUES (?, ?, ?, ?)
    `)
    for (const [index, example] of examples.entries()) {
      const service = services[example.service]
      const employee = staff[example.employee]
      const starts = today.plus({ days: example.day }).set({ hour: example.hour, minute: example.minute })
      const contact = `+90 555 010 00 ${String(index + 1).padStart(2, '0')}`
      const created = Date.now() - (examples.length - index) * 47 * 60_000
      const result = insert.run(businessId, service.id, employee.id, tokenHash(tokenSecret()),
        service.name, employee.name, employee.color, service.price, starts.toMillis(),
        starts.plus({ minutes: service.duration }).toMillis(),
        starts.plus({ minutes: service.duration + service.buffer }).toMillis(),
        example.status, example.name, contact, created)
      if (example.status === 'pending' || index === 3) {
        notification.run(businessId, result.lastInsertRowid, example.status === 'pending' ? 'requested' : 'confirmed', created)
      }
    }
    return account
  })
}
