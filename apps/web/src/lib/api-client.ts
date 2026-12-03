import axios, { AxiosError, InternalAxiosRequestConfig } from 'axios';
import { clearSession, readSessionItem, writeSessionItem, usesCookieAuth } from './session';
import { prepareQueuedWrite, offlineHeaders, removeQueuedWrite, writeFailed, OfflineQueuedError, type QueuedWrite } from './offline-queue';
type QueueRequest = InternalAxiosRequestConfig & { _retry?: boolean; _offlineCommand?: QueuedWrite };
const API_URL = process.env.NEXT_PUBLIC_API_URL;
export const apiClient = axios.create({ baseURL: API_URL ? `${API_URL.replace(/\/$/, '')}/api/v1` : '/api/v1', timeout: 30000, withCredentials: true, headers: { 'Content-Type': 'application/json' } });
apiClient.interceptors.request.use(async config => {
    if (typeof window !== 'undefined') {
        if (!usesCookieAuth()) { const token = readSessionItem('accessToken'); if (token) config.headers.Authorization = 'Bearer ' + token; }
        const request = config as QueueRequest;
        if (!request._offlineCommand && !config.headers.has('X-Offline-Command-ID')) {
            const row = await prepareQueuedWrite(config.url || '', config.method || 'get', config.data, config.headers.get('x-tenant-id') as string | undefined);
            if (row) {
                request._offlineCommand = row;
                Object.entries(offlineHeaders(row)).forEach(([key, value]) => config.headers.set(key, value));
                if (navigator.onLine === false) { await writeFailed(row); throw new OfflineQueuedError(); }
            }
        }
    }
    return config;
});
let refresh: Promise<string> | null = null;
apiClient.interceptors.response.use(async response => {
    const command = (response.config as QueueRequest)._offlineCommand;
    if (command) await removeQueuedWrite(command.id).catch(() => undefined);
    if (response.data?.success === true && 'data' in response.data) response.data = response.data.data;
    return response;
}, async (error: AxiosError<any>) => {
    const request = error.config as QueueRequest | undefined;
    if (error.response?.data?.error?.message) error.response.data.message = error.response.data.error.message;
    if (typeof window !== 'undefined' && error.response?.status === 401 && request && !request._retry && !['/auth/login', '/auth/refresh', '/auth/mfa/verify-login'].includes(request.url || '') && !request.url?.startsWith('/auth/password-reset/')) {
        request._retry = true;
        const cookieAuth = usesCookieAuth();
        const token = cookieAuth ? null : readSessionItem('refreshToken');
        try {
            refresh ||= axios.post((apiClient.defaults.baseURL || '/api/v1') + '/auth/refresh', token ? { refreshToken: token } : {}, { withCredentials: true, timeout: 15000 }).then(res => {
                const data = res.data?.data || res.data;
                if (!cookieAuth) {
                    if (data?.accessToken) writeSessionItem('accessToken', data.accessToken);
                    if (data?.refreshToken) writeSessionItem('refreshToken', data.refreshToken);
                }
                return (data?.accessToken || '') as string;
            }).finally(() => { refresh = null; });
            const newToken = await refresh;
            if (newToken && !cookieAuth) request.headers.Authorization = 'Bearer ' + newToken;
            return apiClient(request);
        } catch {
            clearSession();
            const isPublic = typeof window !== 'undefined' && (['/', '/login', '/register', '/reset-password', '/verify-email'].includes(window.location.pathname) || window.location.pathname.startsWith('/admissions/') || window.location.pathname.startsWith('/school-public/'));
            // Expired authentication must discard all in-memory school data and router caches.
            // eslint-disable-next-line @next/next/no-location-assign-relative-destination
            if (!isPublic && typeof window !== 'undefined') window.location.assign('/login');
        }
    }
    if (request?._offlineCommand) {
        await writeFailed(request._offlineCommand, error.response?.status, error.response?.data?.message).catch(() => undefined);
        if (!error.response) return Promise.reject(new OfflineQueuedError());
    }
    return Promise.reject(error);
});
export const api = {
    login: async (email: string, password: string) => (await apiClient.post('/auth/login', { email, password })).data,
    logout: async () => { try { return (await apiClient.post('/auth/logout')).data; } finally { clearSession(); } },
    getMyChildren: async () => (await apiClient.get('/workspace/children')).data,
    getStudent: async (id: string) => (await apiClient.get('/workspace/student/' + encodeURIComponent(id))).data,
    getStudentInvoices: async (id: string) => (await apiClient.get('/workspace/student/' + encodeURIComponent(id))).data.invoices,
    getStudentPayments: async (id: string) => (await apiClient.get('/workspace/student/' + encodeURIComponent(id))).data.payments,
    getStudentAttendance: async (id: string, _start?: string, _end?: string) => (await apiClient.get('/workspace/student/' + encodeURIComponent(id))).data.attendance,
    getStudentAttendanceReport: async (id: string, _start?: string, _end?: string) => (await apiClient.get('/workspace/student/' + encodeURIComponent(id))).data.attendanceSummary,
    getStudentGrades: async (id: string, _term?: string) => (await apiClient.get('/workspace/student/' + encodeURIComponent(id))).data.grades,
    getStudentReportCards: async (id: string) => (await apiClient.get('/workspace/student/' + encodeURIComponent(id))).data.reportCards,
    getInvoice: async (id: string) => (await apiClient.get('/workspace/invoice/' + encodeURIComponent(id))).data,
    getReportCard: async (id: string) => (await apiClient.get('/workspace/report/' + encodeURIComponent(id))).data,
    getCurrentTerm: async () => (await apiClient.get('/workspace/current-term')).data,
    initiateSTKPush: async (data: { invoiceId: string; phoneNumber: string; amount: number }) => (await apiClient.post('/workspace/pay', data)).data,
    getStudentMe: async () => (await apiClient.get('/students/me')).data,
    getStudentDashboard: async () => (await apiClient.get('/students/me/dashboard')).data,
    getStudentTimetable: async () => (await apiClient.get('/students/me/timetable')).data,
    getStudentAttendanceRecord: async () => (await apiClient.get('/students/me/attendance')).data,
    getStudentGradesInfo: async () => (await apiClient.get('/students/me/grades')).data,
    getStudentReportCardsList: async () => (await apiClient.get('/students/me/report-cards')).data,
    getStudentAssignments: async () => (await apiClient.get('/students/me/assignments')).data,
    getStudentMaterials: async () => (await apiClient.get('/students/me/materials')).data,
};
export default apiClient;
