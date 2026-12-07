// global-perspectives-starter/frontend/src/main.jsx
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@/app/index.css'
import '@/app/bootstrapProxy.js'
import { installErrorSink } from '@/shared/api/errorSink.js'
import { installPreloadReload } from '@/shared/api/preloadReload.js'
import App from '@/app/App.jsx'

installErrorSink()
installPreloadReload()

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
