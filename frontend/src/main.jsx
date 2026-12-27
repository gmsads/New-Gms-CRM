import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'
import { installOutsideClickClose } from './utils/outsideClickClose'

installOutsideClickClose()

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)

// Register PWA Service Worker for app installability and offline support
// Production only: in dev the SW cached Vite modules and turned aborted requests into fake 503s.
if (import.meta.env.PROD && import.meta.env.VITE_GMS_STAGING_PREVIEW !== '1' && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js')
      .then((registration) => {
        console.log('PWA ServiceWorker registered successfully with scope:', registration.scope);
        registration.update();
      })
      .catch((error) => {
        console.error('PWA ServiceWorker registration failed:', error);
      });
  });
}

