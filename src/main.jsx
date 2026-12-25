import React from 'react'
import ReactDOM from 'react-dom/client'
import { GuestProvider } from './lib/store.jsx'
import { captureInviteFromUrl } from './lib/local.js'
import App from './App.jsx'
import './styles.css'

captureInviteFromUrl()
// A link opened in a tab that already has the site: take the new code and start fresh.
window.addEventListener('hashchange', () => captureInviteFromUrl() && location.reload())

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <GuestProvider>
      <App />
    </GuestProvider>
  </React.StrictMode>,
)
