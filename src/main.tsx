import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router'
import '@fontsource-variable/noto-serif-sc/index.css'
import './index.css'
import './release.css'
import App from './App.tsx'
import { initializePwa } from './lib/pwa'

initializePwa()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </StrictMode>,
)
