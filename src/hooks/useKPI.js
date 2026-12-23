import { useMemo } from 'react'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { adminApiFetch } from '../utils/adminApi'
import { getPeriodBounds, getComparePeriodBounds } from '../utils/kpiHelpers'
import { queryKeys } from '../utils/queryKeys'

async function fetchKpi(action, params) {
  const { response, result } = await adminApiFetch('/api/kpi-data', { action, ...params })
  if (response.ok) return result

  const errorMessage = result?.details
    ? result.details.join('; ')
    : result?.error || `Error HTTP ${response.status}: ${response.statusText}`
  const error = new Error(errorMessage)
  error.code = result?.backendCode || result?.code || null
  error.status = response.status
  error.details = result?.details || null
  throw error
}

export function getKpiBounds(period, customDateFrom, customDateTo) {
  if (period === 'custom') {
    if (!customDateFrom || !customDateTo || customDateFrom > customDateTo) return null

    const dateFrom = new Date(`${customDateFrom}T00:00:00`).toISOString()
    const exclusiveEnd = new Date(`${customDateTo}T00:00:00`)
    exclusiveEnd.setDate(exclusiveEnd.getDate() + 1)
    const dateTo = exclusiveEnd.toISOString()
    const duration = new Date(dateTo) - new Date(dateFrom)
    return {
      date_from: dateFrom,
      date_to: dateTo,
      compare_from: new Date(new Date(dateFrom) - duration).toISOString(),
      compare_to: dateFrom,
    }
  }

  const bounds = getPeriodBounds(period)
  const compareBounds = getComparePeriodBounds(period, bounds)
  return {
    date_from: bounds.dateFrom,
    date_to: bounds.dateTo,
    compare_from: compareBounds.dateFrom,
    compare_to: compareBounds.dateTo,
  }
}

export function useKPISingle(action, params = {}, userId, enabled = true) {
  const queryKey = useMemo(() => queryKeys.kpiDetail(userId, action, params), [action, params, userId])
  const query = useQuery({
    queryKey,
    queryFn: () => fetchKpi(action, params),
    enabled: Boolean(userId) && enabled,
    placeholderData: keepPreviousData,
  })

  return {
    data: query.data || null,
    loading: query.isLoading,
    fetching: query.isFetching,
    error: query.error?.message || null,
    errorInfo: query.error ? { code: query.error.code || null, status: query.error.status || null } : null,
    isPlaceholderData: query.isPlaceholderData,
    refresh: query.refetch,
  }
}
