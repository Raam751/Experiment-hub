export const API_BASE = (import.meta.env?.VITE_API_URL || (import.meta.env?.DEV ? 'http://localhost:3000' : '/api')).replace(/\/$/, '');

// A same-origin dashboard proxy keeps cookies first-party. SDK examples use the public API.
const dashboardBase = import.meta.env?.VITE_DASHBOARD_API_URL || API_BASE;

// Remove credentials left behind by earlier dashboard versions. Never read or reuse them.
try { window.localStorage.removeItem('token'); } catch { /* storage may be disabled */ }

async function request(path, options = {}) {
  const headers = { 'Content-Type': 'application/json', 'X-ExperimentHub-Request': '1' };

  let res;
  try {
    res = await fetch(`${dashboardBase}${path}`, { ...options, headers, credentials: 'include', redirect: 'error', signal: AbortSignal.timeout(path.endsWith('/optimize') ? 95000 : 75000) });
  } catch (error) {
    throw new Error(error.name === 'TimeoutError'
      ? 'The API took too long to respond. It may be waking up; please retry.'
      : 'Cannot reach the API. Check your connection or contact the project administrator.');
  }

  let data;
  try {
    data = await res.json();
  } catch {
    if (!res.ok) throw new Error('Server returned an unexpected response');
    if (res.status !== 204) throw new Error('The API returned HTML or invalid JSON. Check the deployment API URL.');
    data = {};
  }

  if (res.status === 401 && path === '/auth/me') return { user: null };
  if (res.status === 401 && !path.startsWith('/auth/')) {
    window.dispatchEvent(new Event('session-expired'));
    throw new Error('Session expired. Please log in again.');
  }

  if (!res.ok) throw new Error(data?.error?.message || data?.error || 'Request failed');
  return data;
}

export const registrationOpen = import.meta.env?.VITE_DISABLE_REGISTRATION !== 'true';
export const startDemo = () => request('/auth/demo', { method: 'POST' });
export const workspaceKey = (method = 'GET') => request('/workspace/key', { method });

// Auth
export const getSession = async () => (await request('/auth/me')).user;
export const logout = () => request('/auth/logout', { method: 'POST' });

export const login = (email, password) =>
  request('/auth/login', { method: 'POST', body: JSON.stringify({ email, password }) });

export const register = (email, password) =>
  request('/auth/register', { method: 'POST', body: JSON.stringify({ email, password }) });

// Experiments
export const getExperiments = () => request('/experiments');
export const getExperimentStats = () => request('/experiments/stats');
export const getExperiment = (id) => request(`/experiments/${id}`);
export const createExperiment = (setup) =>
  request('/experiments', { method: 'POST', body: JSON.stringify(setup) });
export const updateExperimentStatus = (id, status) =>
  request(`/experiments/${id}/status`, { method: 'PATCH', body: JSON.stringify({ status }) });
export const deleteExperiment = (id) =>
  request(`/experiments/${id}`, { method: 'DELETE' });

// Variants
export const getVariants = (expId) => request(`/experiments/${expId}/variants`);
export const createVariant = (expId, name, weight, is_control, metadata = {}) =>
  request(`/experiments/${expId}/variants`, { method: 'POST', body: JSON.stringify({ name, weight, is_control, ...metadata }) });

export const updateVariant = (id, updates) =>
  request(`/variants/${id}`, { method: 'PATCH', body: JSON.stringify(updates) });
export const deleteVariant = (id) => request(`/variants/${id}`, { method: 'DELETE' });

// Metrics
export const getMetrics = (expId, compute = false, source = 'live') =>
  request(`/experiments/${expId}/metrics?compute=${compute}&source=${encodeURIComponent(source)}`);

// Optimize
export const triggerOptimize = (expId) =>
  request(`/experiments/${expId}/optimize`, { method: 'POST' });

export const updateOptimizerSchedule = (expId, minutes) =>
  request(`/experiments/${expId}/optimizer-schedule`, {
    method: 'PATCH', body: JSON.stringify({ optimizer_interval_minutes: minutes })
  });

// Simulate
export const simulateTraffic = (expId, userCount, conversionRates) =>
  request(`/experiments/${expId}/simulate`, {
    method: 'POST',
    body: JSON.stringify({ userCount, conversionRates })
  });

// Assignment Preview
export const previewAssignment = (expId, userId) =>
  request(`/experiments/${expId}/assignment-preview?user_id=${encodeURIComponent(userId)}`);

export const visitDemo = (id, userId) => request(`/experiments/${id}/demo/visit`, { method: 'POST', body: JSON.stringify({ user_id: userId }) });
export const convertDemo = (id, userId) => request(`/experiments/${id}/demo/convert`, { method: 'POST', body: JSON.stringify({ user_id: userId }) });
export const saveDecision = (id, decision) => request(`/experiments/${id}/decision`, { method: 'PATCH', body: JSON.stringify({ decision }) });

export const assignDemo = (id, userId) => request(`/experiments/${id}/demo/assign`, { method: 'POST', body: JSON.stringify({ user_id: userId }) });
export const exposeDemo = (id, userId, variantId) => request(`/experiments/${id}/demo/exposure`, { method: 'POST', body: JSON.stringify({ user_id: userId, variant_id: variantId }) });

export const assistantStatus = () => request('/assistant');
export const askGemini = (task, payload, mock, eligible) =>
  request('/assistant/' + task, { method: 'POST', body: JSON.stringify(mock ? { ...payload, mock: true } : { ...payload, consent: true, eligible }) });
