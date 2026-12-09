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

// Errors from the raw-body helpers below, read the same way as api() does.
async function failure(res, token) {
  if (res.status === 401 && token) window.dispatchEvent(new Event(UNAUTHORIZED_EVENT))
  const data = res.headers.get('content-type')?.includes('application/json') ? await res.json() : null
  return new ApiError(res.status, data?.error || `Request failed (${res.status})`, data?.details)
}

// Sends a CSV file as the request body (the import endpoints read text/csv,
// not JSON) and returns the JSON report.
export async function uploadCsv(path, file) {
  const token = tokenStore.get()
  const res = await fetch(`${BASE_URL}/api${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'text/csv', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: await file.text(),
  })
  if (!res.ok) throw await failure(res, token)
  return res.json()
}

// Downloads a file from the API. The token travels in a header, not a
// cookie, so a plain <a href> can't authenticate: fetch it, then save the blob
// under the name the server chose.
export async function downloadFile(path, fallbackName) {
  const token = tokenStore.get()
  const res = await fetch(`${BASE_URL}/api${path}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  })
  if (!res.ok) throw await failure(res, token)
  const name = /filename="?([^";]+)"?/.exec(res.headers.get('content-disposition') || '')?.[1] || fallbackName
  saveBlob(await res.blob(), name)
}

// Offers a blob as a download, e.g. a CSV template built in the browser.
export function saveBlob(blob, name) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.append(a)
  a.click()
  a.remove()
  URL.revokeObjectURL(url)
}
