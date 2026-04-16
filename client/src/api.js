const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || '').trim().replace(/\/+$/, '');

function buildApiUrl(path) {
  if (!API_BASE_URL) return path;
  return `${API_BASE_URL}${path.startsWith('/') ? path : `/${path}`}`;
}

/** All API calls send cookies (session). */
export async function fetchJson(path, options = {}) {
  const res = await fetch(buildApiUrl(path), {
    credentials: 'include',
    headers: { 'Content-Type': 'application/json', ...options.headers },
    ...options,
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || res.statusText);
  }
  return res.json();
}

export async function logoutDashboard() {
  await fetchJson('/api/auth/logout', { method: 'POST' });
}

export async function logoutWhatsapp() {
  await fetchJson('/api/whatsapp/logout', { method: 'POST' });
}
