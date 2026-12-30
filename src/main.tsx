import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import { LoginGate } from './components/LoginGate'
import './index.css'
import { isLoginRemembered, openWithSplash, playSplash } from './utils/splash'

if (isLoginRemembered()) openWithSplash()
// Back to the portal with the browser's Back button: the page is not loaded again then
window.addEventListener('pageshow', e => { if (e.persisted && isLoginRemembered()) playSplash() })

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <LoginGate><App /></LoginGate>
  </React.StrictMode>,
)
