import './design.css'
import './paylet.css'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App.tsx'
import SuccessToastProvider from './components/SuccessToastProvider'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <SuccessToastProvider><App /></SuccessToastProvider>
  </StrictMode>,
)
