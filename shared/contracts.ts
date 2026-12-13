export interface TimeRange {
  start: string
  end: string
}

export type WeekHours = Record<number, TimeRange[]>

export interface Business {
  id: number
  name: string
  slug: string
  category: string
  description: string
  address: string
  timezone: string
  hours: WeekHours
  slotStep: number
  advanceDays: number
  minNotice: number
  autoConfirm: boolean
  bookingOpen: boolean
  emailNotifications: boolean
}

export interface Account {
  id: number
  name: string
  email: string | null
  demo: boolean
}

export interface Service {
  id: number
  name: string
  description: string
  duration: number
  buffer: number
  price: number | null
  active: boolean
  staffIds: number[]
}

export interface Staff {
  id: number
  name: string
  role: string
  color: number
  hours: WeekHours | null
  active: boolean
}

export interface Closure {
  id: number
  date: string
  reason: string
}

export type AppointmentStatus = 'pending' | 'confirmed' | 'cancelled'

export interface Appointment {
  id: number
  serviceId: number
  staffId: number
  serviceName: string
  staffName: string
  staffColor: number
  price: number | null
  startsAt: number
  endsAt: number
  status: AppointmentStatus
  customerName: string
  customerPhone: string
  customerEmail: string
  notes: string
  createdAt: number
}

export type NotificationKind = 'requested' | 'confirmed' | 'cancelled'

export interface Notification {
  id: number
  appointmentId: number
  kind: NotificationKind
  createdAt: number
  readAt: number | null
  customerName: string
  serviceName: string
  startsAt: number
}

export interface Workspace {
  account: Account
  business: Business
  services: Service[]
  staff: Staff[]
  closures: Closure[]
  publicOrigin: string | null
  emailAvailable: boolean
}

export interface Dashboard {
  today: string
  tomorrow: string
  daily: Appointment[]
  nextDay: Appointment[]
  todayCount: number
  confirmedToday: number
  pendingCount: number
  pendingPreview: Appointment[]
  weekCount: number
}

export interface PublicBusiness {
  name: string
  slug: string
  category: string
  description: string
  address: string
  timezone: string
  autoConfirm: boolean
  bookingOpen: boolean
  demo: boolean
  today: string
  lastDate: string
  services: Array<Omit<Service, 'active' | 'buffer'>>
  staff: Array<Pick<Staff, 'id' | 'name' | 'role' | 'color'>>
}

export interface Slot {
  startsAt: number
  endsAt: number
  staffIds: number[]
}

export interface BookingInput {
  requestKey?: string
  serviceId: number
  staffId: number | null
  startsAt: number
  customerName: string
  customerPhone: string
  customerEmail: string
  notes: string
}

export interface Receipt {
  businessName: string
  businessSlug: string
  address: string
  timezone: string
  serviceName: string
  staffName: string
  startsAt: number
  endsAt: number
  price: number | null
  status: AppointmentStatus
  canCancel: boolean
}
