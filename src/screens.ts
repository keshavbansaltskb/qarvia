/**
 * Every screen except the diner's menu, which is part of the first download.
 * Asking for one twice gives the same promise, so it can be fetched early.
 */
export const screens = {
  app: () => import('./App'),
  home: () => import('./components/MainWebsite').then((m) => ({ default: m.MainWebsite })),
  legal: () => import('./components/LegalPage').then((m) => ({ default: m.LegalPage })),
  auth: () => import('./components/AuthPortal').then((m) => ({ default: m.AuthPortal })),
  dashboard: () => import('./components/RestaurantDashboard').then((m) => ({ default: m.RestaurantDashboard })),
  staff: () => import('./components/StaffBoard').then((m) => ({ default: m.StaffBoard })),
  admin: () => import('./components/admin/AdminConsole').then((m) => ({ default: m.AdminConsole })),
};
