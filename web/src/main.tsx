import { createRoot } from 'react-dom/client'
import { BrowserRouter, Route, Routes } from 'react-router-dom'
import '@fontsource-variable/inter'
import '@fontsource-variable/manrope'
import './styles.css'
import { AuthPage } from './auth'
import { Panel } from './panel'
import { PublicBooking, ReceiptPage } from './public-booking'

createRoot(document.getElementById('root')!).render(
  <BrowserRouter>
    <Routes>
      <Route path="/giris" element={<AuthPage mode="login" />} />
      <Route path="/kayit" element={<AuthPage mode="register" />} />
      <Route path="/r/:slug" element={<PublicBooking />} />
      <Route path="/randevu/:token" element={<ReceiptPage />} />
      <Route path="/*" element={<Panel />} />
    </Routes>
  </BrowserRouter>,
)
