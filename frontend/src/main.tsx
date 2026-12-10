import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import './fonts.css'
import App from './App.tsx'
import SuccessToastProvider from './components/SuccessToastProvider'
import './theme.css'
import './appearance.css'
import './application-theme.css'
import './components/landing-redesign.css'
import './components/dashboard-refresh.css'
import './app-ui.css'
import './components/groups-midnight.css'
import './application-palette.css'
import './workspace.css'
import './typography.css'
import './signed-in.css'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <SuccessToastProvider><App /></SuccessToastProvider>
  </StrictMode>,
)
