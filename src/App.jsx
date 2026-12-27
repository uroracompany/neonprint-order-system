import { Suspense } from 'react'
import { Navigate, Routes, Route, BrowserRouter } from 'react-router-dom'
import ProtectedRoute from './ProtectedRoute'
import ErrorBoundary from './components/ErrorBoundary'
import { AuthProvider } from './contexts/AuthProvider'
import { useAuth } from './hooks/useAuth'
import AdminInterventionAlert from './components/orders/AdminInterventionAlert'
import ConnectionStatusBanner from './components/ConnectionStatusBanner'
import PageLoader from './components/ui/PageLoader'
import TrackingShell from './components/tracking/TrackingShell'
import TrackingSkeleton from './components/tracking/TrackingSkeleton'
import { lazyWithRetry } from './utils/lazyWithRetry'
import './App.css'
import './css-components/order-deadline.css'

// The page of this address starts downloading now, while the session is checked, instead of after it.
const WORK_PAGES = {
  '/dashboard': () => import('./pages/page-admin'),
  '/designer': () => import('./pages/page-designer'),
  '/page-seller': () => import('./pages/pages-seller'),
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
const PageSeller = lazyWithRetry(WORK_PAGES['/page-seller'])
const PageSemiAdmin = lazyWithRetry(() => import('./pages/page-semi-admin'))
const PageQuote = lazyWithRetry(WORK_PAGES['/quote'])
const PageProduction = lazyWithRetry(WORK_PAGES['/production'])
const PageDelivery = lazyWithRetry(WORK_PAGES['/delivery'])
const PageTracking = lazyWithRetry(() => import('./pages/page-tracking'))

// Ventas and the Semi-Administrador share the address, which the notifications already sent use.
function SalesRoute() {
  const { profile } = useAuth()
  return profile?.role === 'semi_admin' ? <PageSemiAdmin /> : <PageSeller />
}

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
              <Route path="/page-seller" element={<ProtectedRoute allowed={["seller", "semi_admin"]}><SalesRoute /></ProtectedRoute>} />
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
