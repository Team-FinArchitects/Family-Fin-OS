import axios from 'axios'

const api = axios.create({
  baseURL: '/api',
  headers: { 'Content-Type': 'application/json' },
})

// Attach JWT on every request
api.interceptors.request.use((config) => {
  const token = localStorage.getItem('token')
  if (token) config.headers.Authorization = `Bearer ${token}`
  return config
})

// Handle 401 — auto logout
api.interceptors.response.use(
  (res) => res,
  (err) => {
    if (err.response?.status === 401) {
      localStorage.removeItem('token')
      localStorage.removeItem('user')
      window.location.href = '/login'
    }
    return Promise.reject(err)
  }
)

export default api

// ─── Auth ────────────────────────────────────────────────────────────────────
export const authApi = {
  login:    (data) => api.post('/auth/login', data),
  register: (data) => api.post('/auth/register', data),
  me:       ()     => api.get('/auth/me'),
}

// ─── Members ─────────────────────────────────────────────────────────────────
export const membersApi = {
  list:   ()           => api.get('/members/'),
  add:    (data)       => api.post('/members/', data),
  update: (id, data)   => api.put(`/members/${id}`, data),
  remove: (id)         => api.delete(`/members/${id}`),
}

// ─── Portfolio ───────────────────────────────────────────────────────────────
export const portfolioApi = {
  list:          (memberId) => api.get('/portfolio/', { params: memberId ? { member_id: memberId } : {} }),
  add:           (data)     => api.post('/portfolio/', data),
  remove:        (id)       => api.delete(`/portfolio/${id}`),
  uploadCas:     (formData) => api.post('/portfolio/upload-cas', formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
  }),
}

// ─── Insurance ───────────────────────────────────────────────────────────────
export const insuranceApi = {
  list:    (memberId) => api.get('/insurance/', { params: memberId ? { member_id: memberId } : {} }),
  add:     (data)     => api.post('/insurance/', data),
  update:  (id, data) => api.put(`/insurance/${id}`, data),
  remove:  (id)       => api.delete(`/insurance/${id}`),
  summary: ()         => api.get('/insurance/summary'),
}

// ─── Net Worth ────────────────────────────────────────────────────────────────
export const networthApi = {
  summary:       (memberId) => api.get('/networth/summary', { params: memberId ? { member_id: memberId } : {} }),
  listAssets:    (memberId) => api.get('/networth/assets', { params: memberId ? { member_id: memberId } : {} }),
  addAsset:      (data)     => api.post('/networth/assets', data),
  updateAsset:   (id, data) => api.put(`/networth/assets/${id}`, data),
  removeAsset:   (id)       => api.delete(`/networth/assets/${id}`),
  listLiabs:     (memberId) => api.get('/networth/liabilities', { params: memberId ? { member_id: memberId } : {} }),
  addLiab:       (data)     => api.post('/networth/liabilities', data),
  updateLiab:    (id, data) => api.put(`/networth/liabilities/${id}`, data),
  removeLiab:    (id)       => api.delete(`/networth/liabilities/${id}`),
}

// ─── Tax Harvesting ──────────────────────────────────────────────────────────
export const taxApi = {
  recommendations: (memberId, fy) => api.get('/taxharvest/recommendations', {
    params: { ...(memberId ? { member_id: memberId } : {}), fy },
  }),
  aiAnalysis: (memberId, fy) => api.post('/taxharvest/ai-analysis', null, {
    params: { ...(memberId ? { member_id: memberId } : {}), fy },
  }),
}

// ─── AI Agent ────────────────────────────────────────────────────────────────
export const aiApi = {
  analyse:    (data) => api.post('/ai/analyse', data),
  insights:   ()     => api.post('/ai/portfolio-insights'),
}

// ─── Dashboard ───────────────────────────────────────────────────────────────
export const dashboardApi = {
  summary: (memberId) => api.get('/dashboard/summary', {
    params: memberId ? { member_id: memberId } : {},
  }),
}

// ─── Share ────────────────────────────────────────────────────────────────────
export const shareApi = {
  generate: (data)  => api.post('/share/generate', data),
  view:     (token) => api.get(`/share/view/${token}`),
}
