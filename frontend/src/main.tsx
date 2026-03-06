import React from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'

// Spinner keyframe (injected globally)
const style = document.createElement('style')
style.textContent = `@keyframes spin { to { transform: rotate(360deg); } }`
document.head.appendChild(style)

createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
)
