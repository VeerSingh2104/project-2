// Synchronisation: a tiny publish/subscribe bus between the realtime
// connection and every useApi() on screen. When the server reports that a
// collection changed, each mounted request whose path depends on it refetches.
// Nothing is patched by hand on the client, so the screen always shows what
// the server says, and there is one code path for loading and for syncing.

// Which API paths depend on which collection.
const DEPENDS = {
  stockmovements: ['/items', '/alerts', '/dashboard'], // on-hand totals, stock by location, history, alerts
  itemevents: ['/items'],
  items: ['/items', '/alerts', '/dashboard'], // incl. reorder levels, archive, alert dismissals
  categories: ['/categories', '/items', '/alerts', '/dashboard'], // lists show category names
  locations: ['/locations', '/items', '/dashboard'], // stock by location lists locations
  users: ['/users', '/locations'], // locations show assigned staff
  me: ['/locations', '/items'], // my assignments change what I can do
}

const listeners = new Set()

export function onSync(listener) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

// collection: a collection name from the server, or '*' for "everything".
export function publishSync(collection) {
  for (const listener of listeners) listener(collection)
}

export function pathDependsOn(path, collection) {
  if (collection === '*') return true
  return (DEPENDS[collection] || []).some((prefix) => path === prefix || path.startsWith(`${prefix}/`) || path.startsWith(`${prefix}?`))
}
