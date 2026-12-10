import axios from 'axios';

const API_BASE_URL = import.meta.env.VITE_API_URL || '/api';

export const TOKEN_STORAGE_KEY = 'docsync_token';
export const SESSION_EXPIRED_EVENT = 'docsync:session-expired';

export const apiClient = axios.create({
  baseURL: API_BASE_URL,
  headers: {
    'Content-Type': 'application/json',
  },
  timeout: 30000,
});

apiClient.interceptors.request.use((config) => {
  const token = localStorage.getItem(TOKEN_STORAGE_KEY);
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

apiClient.interceptors.response.use(
  (response) => response,
  (error) => {
    const status = error?.response?.status;
    const token = localStorage.getItem(TOKEN_STORAGE_KEY);
    if (status === 401 && token && error.config?.headers?.Authorization === `Bearer ${token}` &&
        !['/auth/login', '/auth/register'].includes(error.config?.url)) {
      localStorage.removeItem(TOKEN_STORAGE_KEY);
      window.dispatchEvent(new Event(SESSION_EXPIRED_EVENT));
    }
    const message =
      error?.response?.data?.error ||
      error?.response?.data?.message ||
      error?.message ||
      'An unexpected network error occurred';
    return Promise.reject(new Error(message));
  }
);

export const authApi = {
  register: (data) => apiClient.post('/auth/register', data).then((r) => r.data),
  login: (data) => apiClient.post('/auth/login', data).then((r) => r.data),
  me: () => apiClient.get('/auth/me').then((r) => r.data),
  updateMe: (data) => apiClient.put('/auth/me', data).then((r) => r.data),
};

export const reposApi = {
  list: () => apiClient.get('/repos').then((r) => r.data),
  create: (data) => apiClient.post('/repos', data).then((r) => r.data),
  update: (id, data) => apiClient.patch(`/repos/${id}`, data).then((r) => r.data),
  remove: (id) => apiClient.delete(`/repos/${id}`).then((r) => r.data),
  bootstrap: (id, options = {}) =>
    apiClient.post(`/repos/${id}/bootstrap`, options).then((r) => r.data),
  simulatePush: (data) => apiClient.post('/webhooks/simulate', data).then((r) => r.data),
};

export const jobsApi = {
  analytics: () => apiClient.get('/jobs/analytics').then((r) => r.data),
  list: (params) => apiClient.get('/jobs', { params }).then((r) => r.data),
  get: (id) => apiClient.get(`/jobs/${id}`).then((r) => r.data),
  updateSuggestedDoc: (id, suggestedDoc) =>
    apiClient.put(`/jobs/${id}`, { suggestedDoc }).then((r) => r.data),
  mergePr: (id, options = {}) =>
    apiClient.post(`/jobs/${id}/merge-pr`, options).then((r) => r.data),
  retry: (id) => apiClient.post(`/jobs/${id}/retry`).then((r) => r.data),
};

export const healthApi = {
  check: () => apiClient.get('/health', {
    validateStatus: (status) => status === 200 || status === 503,
  }).then(({ data }) => {
    if (!['ok', 'degraded'].includes(data?.status)) throw new Error('Service status is unavailable.');
    return data;
  }),
};
