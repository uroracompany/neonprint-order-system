import { Suspense } from 'react'
import { QueryClientProvider } from '@tanstack/react-query'
import { Routes, Route, BrowserRouter } from 'react-router-dom'
import ProtectedRoute from './ProtectedRoute'
import ErrorBoundary from './components/ErrorBoundary'
import { AuthProvider } from './contexts/AuthProvider'
import AdminInterventionAlert from './components/orders/AdminInterventionAlert'
import ConnectionStatusBanner from './components/ConnectionStatusBanner'
import TrackingShell from './components/tracking/TrackingShell'
import TrackingSkeleton from './components/tracking/TrackingSkeleton'
import { lazyWithRetry } from './utils/lazyWithRetry'
import { queryClient } from './queryClient'
import './App.css'
import './css-components/order-deadline.css'

const Lobby = lazyWithRetry(() => import('./pages/lobby'))
const Dashboard = lazyWithRetry(() => import('./pages/dashboard'))
const PageDesigner = lazyWithRetry(() => import('./pages/page-designer'))
const PageSeller = lazyWithRetry(() => import('./pages/pages-seller'))
const PageQuote = lazyWithRetry(() => import('./pages/page-quote'))
const PageProduction = lazyWithRetry(() => import('./pages/page-production'))
const PageDelivery = lazyWithRetry(() => import('./pages/page-delivery'))
const PageTracking = lazyWithRetry(() => import('./pages/page-tracking'))

function App() {
  return (
    <ErrorBoundary>
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <BrowserRouter>
            <AdminInterventionAlert />
            <ConnectionStatusBanner />
            <Suspense fallback={<div className="app-route-loading">Cargando...</div>}>
              <Routes>
                <Route path="/" element={<Lobby />} />
                <Route path="/track/:token" element={<Suspense fallback={<TrackingShell><TrackingSkeleton /></TrackingShell>}><PageTracking /></Suspense>} />

                <Route path="/dashboard" element={<ProtectedRoute allowed={["admin"]}><Dashboard /></ProtectedRoute>} />
                <Route path="/designer" element={<ProtectedRoute allowed={["designer"]}><PageDesigner /></ProtectedRoute>} />
                <Route path="/page-seller" element={<ProtectedRoute allowed={["seller", "semi_admin"]}><PageSeller /></ProtectedRoute>} />
                <Route path="/quote" element={<ProtectedRoute allowed={["quote"]}><PageQuote /></ProtectedRoute>} />
                <Route path="/production" element={<ProtectedRoute allowed={["digital_producer", "dtf_producer", "ploteo_producer"]}><PageProduction /></ProtectedRoute>} />
                <Route path="/delivery" element={<ProtectedRoute allowed={["delivery"]}><PageDelivery /></ProtectedRoute>} />
              </Routes>
            </Suspense>
          </BrowserRouter>
        </AuthProvider>
      </QueryClientProvider>
    </ErrorBoundary>
  )
}

export default App
