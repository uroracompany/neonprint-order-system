export const queryKeys = {
  adminHome: (userId, period) => ['admin-home', userId, ...(period ? [period] : [])],
  kpiDetail: (userId, action, params) => ['kpi', userId, 'detail', action, params],
}
