import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App.tsx'
import './index.css'
import './theme.css'

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
)

// 브라우저가 저장 공간을 임의로 비우지 않도록 요청
navigator.storage?.persist?.().catch(() => { /* ignore */ })
