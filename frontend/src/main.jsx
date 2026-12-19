import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'

try {
  for (const key of ['authToken', 'studentToken', 'user', 'student']) localStorage.removeItem(key)
} catch {
  // Sign-in is available when browser storage is blocked.
}

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
