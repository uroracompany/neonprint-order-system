import { Suspense } from 'react'
import { Navigate, Routes, Route, BrowserRouter, useLocation } from 'react-router-dom'
import ProtectedRoute from './ProtectedRoute'
import ErrorBoundary from './components/ErrorBoundary'
import { AuthProvider } from './contexts/AuthProvider'
import AdminInterventionAlert from './components/orders/AdminInterventionAlert'
import ConnectionStatusBanner from './components/ConnectionStatusBanner'
import PageLoader from './components/ui/PageLoader'
import TrackingShell from './components/tracking/TrackingShell'
import TrackingSkeleton from './components/tracking/TrackingSkeleton'
import { lazyWithRetry } from './utils/lazyWithRetry'
import './App.css'

// The page of this address starts downloading now, while the session is checked, instead of after it.
const WORK_PAGES = {
  '/dashboard': () => import('./pages/page-admin'),
  '/designer': () => import('./pages/page-designer'),
  '/page-seller': () => import('./pages/page-semi-admin'),
  '/quote': () => import('./pages/page-quote'),
  '/production': () => import('./pages/page-production'),
  '/delivery': () => import('./pages/page-delivery'),
}
WORK_PAGES[window.location.pathname]?.().catch(() => {})

// The login's typeface arrives behind the spinner (1.5 s at most), so its text never changes in view.
const Lobby = lazyWithRetry(async () => {
  const page = await import('./pages/lobby')
  const font = document.fonts?.load('700 16px "Plus Jakarta Sans Variable"').catch(() => undefined)
  await Promise.race([font, new Promise((resolve) => setTimeout(resolve, 1500))])
  return page
})
const PageAdmin = lazyWithRetry(WORK_PAGES['/dashboard'])
const PageDesigner = lazyWithRetry(WORK_PAGES['/designer'])
const PageSemiAdmin = lazyWithRetry(WORK_PAGES['/page-seller'])
const PageQuote = lazyWithRetry(WORK_PAGES['/quote'])
const PageProduction = lazyWithRetry(WORK_PAGES['/production'])
const PageDelivery = lazyWithRetry(WORK_PAGES['/delivery'])
const PageTracking = lazyWithRetry(() => import('./pages/page-tracking'))

// Keeps what the address asked to open.
const MovedTo = ({ path }) => <Navigate to={{ pathname: path, search: useLocation().search }} replace />

function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <BrowserRouter>
          <AdminInterventionAlert />
          <ConnectionStatusBanner />
          <Suspense fallback={<PageLoader />}>
            <Routes>
              <Route path="/" element={<Lobby />} />
              <Route path="/track/:token" element={<Suspense fallback={<TrackingShell><TrackingSkeleton /></TrackingShell>}><PageTracking /></Suspense>} />

              <Route path="/dashboard" element={<ProtectedRoute allowed={["admin"]}><PageAdmin /></ProtectedRoute>} />
              <Route path="/designer" element={<ProtectedRoute allowed={["designer"]}><PageDesigner /></ProtectedRoute>} />
              {/* The address of when Ventas existed: the notifications already sent use it. */}
              <Route path="/page-seller" element={<ProtectedRoute allowed={["semi_admin"]}><PageSemiAdmin /></ProtectedRoute>} />
              {/* The address of when Control de facturación and Caja were two sections: the notifications already sent use it. */}
              <Route path="/billing" element={<MovedTo path="/quote" />} />
              <Route path="/quote" element={<ProtectedRoute allowed={["quote"]}><PageQuote /></ProtectedRoute>} />
              <Route path="/production" element={<ProtectedRoute allowed={["digital_producer", "dtf_producer", "ploteo_producer"]}><PageProduction /></ProtectedRoute>} />
              <Route path="/delivery" element={<ProtectedRoute allowed={["delivery"]}><PageDelivery /></ProtectedRoute>} />
              {/* An address that does not exist: the start, which takes who is signed in to their section. */}
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </Suspense>
        </BrowserRouter>
      </AuthProvider>
    </ErrorBoundary>
  )
}

export default App
