import { createRoot } from 'react-dom/client'
import { App } from './App'
import './styles.css'

createRoot(document.getElementById('root')!).render(<App />)
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  // Leave any update waiting until all pages using this version are closed.
  const base = import.meta.env.BASE_URL
  void navigator.serviceWorker.register(base + 'sw.js', { scope: base }).catch(() => {})
}
