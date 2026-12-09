import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import './index.css'
import { installResilientFetch } from './lib/resilientFetch'
import { WakingNotice } from './components/WakingNotice'
import { ErrorBoundary } from './components/ErrorBoundary'
import { installChunkRecovery } from './lib/chunkRecovery'

installResilientFetch()
installChunkRecovery()

// The landing chunk starts downloading next to the app chunk, not after it.
if (location.pathname === '/') void import('./landing/LandingPage')

createRoot(document.getElementById('root') as HTMLElement).render(
  <StrictMode>
    <ErrorBoundary fullPage><App /></ErrorBoundary>
    <WakingNotice />
  </StrictMode>,
)

// R20b: the static /app shell in index.html stays until React has painted its first frame.
requestAnimationFrame(() => requestAnimationFrame(() => document.getElementById('po-app-boot')?.remove()))
