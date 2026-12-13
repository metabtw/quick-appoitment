import { createContext, useContext } from 'react'
import type { Workspace } from '../../shared/contracts.js'

export const PanelContext = createContext<{
  workspace: Workspace
  revision: number
  refresh: () => void
  showToast: (message: string) => void
  openBooking: () => void
  openAppointment: (id: number) => void
} | null>(null)

export function usePanel() {
  const context = useContext(PanelContext)
  if (!context) throw new Error('Panel bağlamı erişilebilir değil.')
  return context
}
