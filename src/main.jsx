
import React from 'react'
import ReactDOM from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import AppRouter from './routes/AppRouter.jsx'
import { AppStateProvider } from './state/AppStateProvider.jsx'
import './index.css'

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <AppStateProvider>
      <BrowserRouter>
        <AppRouter />
      </BrowserRouter>
    </AppStateProvider>
  </React.StrictMode>
)

