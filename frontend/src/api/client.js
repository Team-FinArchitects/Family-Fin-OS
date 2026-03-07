import axios from 'axios'

const api = axios.create({
  baseURL: '/api',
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
  login: (data) => api.post('/auth/login', data),
  register: (data) => api.post('/auth/register', data),
  me: () => api.get('/auth/me'),
  updateProfile: (data) => api.patch('/auth/profile', data),

  // Mobile OTP auth
  checkMobile: (mobile) => api.post('/auth/check-mobile', { mobile }),
  registerMobile: (data) => api.post('/auth/register-mobile', data),
  sendOtp: (mobile) => api.post('/auth/send-otp', { mobile }),
  verifyOtp: (mobile, otp) => api.post('/auth/verify-otp', { mobile, otp }),
}

// ─── Members ─────────────────────────────────────────────────────────────────
export const membersApi = {
  list: () => api.get('/members/'),
  add: (data) => api.post('/members/', data),
  update: (id, data) => api.put(`/members/${id}`, data),
  remove: (id) => api.delete(`/members/${id}`),
}

// ─── Portfolio ───────────────────────────────────────────────────────────────
export const portfolioApi = {
  list: (memberId) => api.get('/portfolio/', { params: memberId ? { member_id: memberId } : {} }),
  add: (data) => api.post('/portfolio/', data),
  remove: (id) => api.delete(`/portfolio/${id}`),
  uploadCas: (formData) => api.post('/portfolio/upload-cas', formData),
  getLatestInsight: (memberId) => api.get('/portfolio/insights/latest', {
    params: memberId ? { member_id: memberId } : {},
  }),
  generateInsight: (memberId) => api.post('/portfolio/insights/generate', { member_id: memberId }),
}

// ─── Insurance ───────────────────────────────────────────────────────────────
export const insuranceApi = {
  list: (memberId) => api.get('/insurance/', { params: memberId ? { member_id: memberId } : {} }),
  add: (data) => api.post('/insurance/', data),
  update: (id, data) => api.put(`/insurance/${id}`, data),
  remove: (id) => api.delete(`/insurance/${id}`),
  summary: () => api.get('/insurance/summary'),
}

// ─── Net Worth ────────────────────────────────────────────────────────────────
export const networthApi = {
  summary: (memberId) => api.get('/networth/summary', { params: memberId ? { member_id: memberId } : {} }),
  listAssets: (memberId) => api.get('/networth/assets', { params: memberId ? { member_id: memberId } : {} }),
  addAsset: (data) => api.post('/networth/assets', data),
  updateAsset: (id, data) => api.put(`/networth/assets/${id}`, data),
  removeAsset: (id) => api.delete(`/networth/assets/${id}`),
  listLiabs: (memberId) => api.get('/networth/liabilities', { params: memberId ? { member_id: memberId } : {} }),
  addLiab: (data) => api.post('/networth/liabilities', data),
  updateLiab: (id, data) => api.put(`/networth/liabilities/${id}`, data),
  removeLiab: (id) => api.delete(`/networth/liabilities/${id}`),
}

// ─── Tax Harvesting ──────────────────────────────────────────────────────────
export const taxApi = {
  // New: structured AI agent plan for a specific member
  agentPlan: (memberId, fy) => api.post('/taxharvest/agent-plan', null, {
    params: { member_id: memberId, fy },
  }),
  // Legacy endpoints (kept for backward compat)
  recommendations: (memberId, fy) => api.get('/taxharvest/recommendations', {
    params: { ...(memberId ? { member_id: memberId } : {}), fy },
  }),
  aiAnalysis: (memberId, fy) => api.post('/taxharvest/ai-analysis', null, {
    params: { ...(memberId ? { member_id: memberId } : {}), fy },
  }),
}

// ─── AI Agent ────────────────────────────────────────────────────────────────
export const aiApi = {
  analyse: (data) => api.post('/ai/analyse', data),
  insights: () => api.post('/ai/portfolio-insights'),
}

// ─── Dashboard ───────────────────────────────────────────────────────────────
export const dashboardApi = {
  summary: (memberId) => api.get('/dashboard/summary', {
    params: memberId ? { member_id: memberId } : {},
  }),
}

// ─── Share ────────────────────────────────────────────────────────────────────
export const shareApi = {
  generate: (data) => api.post('/share/generate', data),
  view: (token) => api.get(`/share/view/${token}`),
}

// ─── Account Aggregator (AA) + MF Central + CIBIL ────────────────────────────
export const aggregatorApi = {
  // Finvu AA — get redirect URL then do window.location.href = url
  getAARedirectUrl: (memberId) => api.get('/aggregator/aa/redirect-url', {
    params: { member_id: memberId },
  }),
  listFIPs: () => api.get('/aggregator/aa/fip-list'),

  // MF Central — get redirect URL with PAN
  getMFCentralRedirectUrl: (memberId, pan) => api.get('/aggregator/mfcentral/redirect-url', {
    params: { member_id: memberId, pan },
  }),

  // CIBIL — get redirect URL for credit report + liabilities
  getCIBILRedirectUrl: (memberId) => api.get('/aggregator/cibil/redirect-url', {
    params: { member_id: memberId },
  }),
}

// ─── Portfolio Insights (Part A — auto on CAS upload + manual) ───────────────
export const portfolioInsightsApi = {
  get: (memberId) => api.get(`/members/${memberId}/portfolio-insights`),
  generate: (memberId) => api.post(`/members/${memberId}/portfolio-insights/generate`),
  refresh: (memberId) => api.post(`/members/${memberId}/portfolio-insights/refresh`),
}

// ─── Portfolio AI Analysis (Part B — user-triggered only) ────────────────────
export const portfolioAIInsightsApi = {
  get: (memberId) => api.get(`/members/${memberId}/portfolio-insights/ai-analysis`),
  generate: (memberId) => api.post(`/members/${memberId}/portfolio-insights/ai-analysis/generate`),
}

// ─── DigiLocker ───────────────────────────────────────────────────────────────
export const digilockerApi = {
  getAuthUrl: (memberId) => api.get('/digilocker/auth-url', {
    params: memberId ? { member_id: memberId } : {},
  }),
  fetchDocuments: (memberId) => api.get('/digilocker/documents', {
    params: memberId ? { member_id: memberId } : {},
  }),
  handleCallback: (code, state) => api.get('/digilocker/callback', {
    params: { code, state },
  }),
}

// ─── Integrations ─────────────────────────────────────────────────────────────
export const integrationsApi = {
  connect: (data) => api.post('/integrations/connect', data),
}

