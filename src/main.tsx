import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import { LoginGate } from './components/LoginGate'
import './index.css'
import { openWithSplash, playSplash } from './utils/splash'

openWithSplash()
// Back to the portal with the browser's Back button: the page is not loaded again then
window.addEventListener('pageshow', e => { if (e.persisted) playSplash() })

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <LoginGate><App /></LoginGate>
  </React.StrictMode>,
)
