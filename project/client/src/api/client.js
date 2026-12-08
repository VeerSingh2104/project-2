// Thin wrapper around fetch: adds the base URL and auth header, parses JSON,
// and turns non-2xx responses into an ApiError the UI can display.

export const BASE_URL = import.meta.env.VITE_API_URL || ''
const TOKEN_KEY = 'inventory.token'

export const tokenStore = {
  get: () => localStorage.getItem(TOKEN_KEY),
  set: (token) => localStorage.setItem(TOKEN_KEY, token),
  clear: () => localStorage.removeItem(TOKEN_KEY),
}

export class ApiError extends Error {
  constructor(status, message, details) {
    super(message)
    this.status = status
    this.details = details
  }
}

// Fired when the server says our session is no longer valid, so the auth
// context can sign the user out no matter which request noticed it.
export const UNAUTHORIZED_EVENT = 'inventory:unauthorized'

export async function api(path, { method = 'GET', body, headers = {} } = {}) {
  const token = tokenStore.get()
  const res = await fetch(`${BASE_URL}/api${path}`, {
    method,
    headers: {
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...headers,
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  })

  const isJson = res.headers.get('content-type')?.includes('application/json')
  const data = isJson ? await res.json() : null

  if (!res.ok) {
    if (res.status === 401 && token) {
      window.dispatchEvent(new Event(UNAUTHORIZED_EVENT))
    }
    throw new ApiError(res.status, data?.error || `Request failed (${res.status})`, data?.details)
  }
  return data
}
