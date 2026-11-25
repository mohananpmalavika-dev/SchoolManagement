import { setQueueIdentity } from './offline-queue';
export const teacherRoles = ['TEACHER', 'CLASS_TEACHER', 'EXAM_OFFICER'];
export const schoolRoles = ['SCHOOL_OWNER', 'PRINCIPAL', 'DEPUTY_PRINCIPAL', 'SCHOOL_ADMIN', 'ACCOUNTANT', 'LIBRARIAN', 'TRANSPORT_OFFICER', 'RECEPTIONIST', 'AUDITOR'];
export const predictiveAnalyticsRoles = ['SCHOOL_OWNER', 'PRINCIPAL', 'DEPUTY_PRINCIPAL', 'SCHOOL_ADMIN'];
export function homeForRole(role: string) {
  if (role === 'SUPER_ADMIN') return '/admin/dashboard';
  if (teacherRoles.includes(role)) return '/teacher/dashboard';
  if (schoolRoles.includes(role)) return '/school/dashboard';
  if (role === 'STUDENT') return '/student/dashboard';
  return '/dashboard';
}
export function usesCookieAuth() {
  return process.env.NEXT_PUBLIC_AUTH_STORAGE === 'cookie' ||
    (process.env.NEXT_PUBLIC_AUTH_STORAGE !== 'localStorage' && process.env.NODE_ENV === 'production');
}
export function readSessionItem(key: string): string | null {
  try { return typeof window === 'undefined' ? null : window.localStorage.getItem(key); }
  catch { return null; }
}
export function writeSessionItem(key: string, value: string) {
  try { if (typeof window !== 'undefined') window.localStorage.setItem(key, value); }
  catch { /* Cookie sessions can continue when browser storage is unavailable. */ }
}
export function removeSessionItem(key: string) {
  try { if (typeof window !== 'undefined') window.localStorage.removeItem(key); }
  catch { /* Cookie sessions can continue when browser storage is unavailable. */ }
}
export function clearSession() {
  setQueueIdentity(null);
  if ('serviceWorker' in navigator) void navigator.serviceWorker.getRegistration('/').then(registration =>
    registration?.active?.postMessage({ type: 'PUSH_LOGOUT' })).catch(() => undefined);
  for (const key of ['user', 'accessToken', 'refreshToken', 'adminToken', 'adminUser']) removeSessionItem(key);
}
