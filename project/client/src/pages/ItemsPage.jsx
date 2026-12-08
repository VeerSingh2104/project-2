import { useRef, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { useAuth } from '../auth/AuthContext'
import { useApi } from '../hooks/useApi'
import ItemFormModal from '../components/ItemFormModal'
import { Badge, Button, ErrorBanner, PageHeader, Table } from '../components/ui'

// Every filter lives in the URL, so refresh, back/forward and shared links all
// reproduce the same list. Only non-default values are written, which keeps
// URLs short and means the API query string is just the page's own.
const DEFAULTS = {
  q: '',
  category: '',
  location: '',
  archived: 'false',
  lowStock: 'false',
  sort: 'name',
  dir: 'asc',
  page: '1',
}
const SEARCH_DELAY_MS = 300

const filterClass = 'rounded border border-slate-300 bg-white px-2 py-1.5 text-sm'

export default function ItemsPage() {
  const { isManager } = useAuth()
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const [creating, setCreating] = useState(false)
  const get = (key) => params.get(key) ?? DEFAULTS[key]

  // Search box keeps its own text and pushes it to the URL after a pause.
  const [searchText, setSearchText] = useState(get('q'))
  const searchTimer = useRef(null)

  const update = (changes) => {
    const next = new URLSearchParams(params)
    for (const [key, value] of Object.entries(changes)) {
      if (value === '' || value === DEFAULTS[key]) next.delete(key)
      else next.set(key, value)
    }
    // Any change other than turning the page starts again from page 1.
    if (!('page' in changes)) next.delete('page')
    setParams(next, { replace: true })
  }

  const onSearchChange = (e) => {
    const value = e.target.value
    setSearchText(value)
    clearTimeout(searchTimer.current)
    searchTimer.current = setTimeout(() => update({ q: value.trim() }), SEARCH_DELAY_MS)
  }

  const categories = useApi('/categories').data?.categories || []
  const locations = useApi('/locations').data?.locations || []
  const { data, error, loading } = useApi(`/items?${params.toString()}`)
  const items = data?.items || []
  const locationFilter = locations.find((l) => l.id === get('location'))

  const hasFilters = ['q', 'category', 'location', 'lowStock', 'archived'].some((k) => get(k) !== DEFAULTS[k])

  return (
    <div className="space-y-4">
      <PageHeader title="Items">{isManager && <Button onClick={() => setCreating(true)}>New item</Button>}</PageHeader>

      <div className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 bg-white p-3">
        <input
          type="search"
          value={searchText}
          onChange={onSearchChange}
          placeholder="Search name or SKU"
          aria-label="Search name or SKU"
          className={`${filterClass} w-56`}
        />
        <select aria-label="Category" value={get('category')} onChange={(e) => update({ category: e.target.value })} className={filterClass}>
          <option value="">All categories</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        <select aria-label="Location" value={get('location')} onChange={(e) => update({ location: e.target.value })} className={filterClass}>
          <option value="">All locations</option>
          {locations.map((l) => (
            <option key={l.id} value={l.id}>
              Stocked at {l.code}
            </option>
          ))}
        </select>
        <select aria-label="Status" value={get('archived')} onChange={(e) => update({ archived: e.target.value })} className={filterClass}>
          <option value="false">Active</option>
          <option value="true">Archived</option>
          <option value="all">Active and archived</option>
        </select>
        <label className="flex items-center gap-1.5 text-sm">
          <input
            type="checkbox"
            checked={get('lowStock') === 'true'}
            onChange={(e) => update({ lowStock: String(e.target.checked) })}
          />
          At or below reorder level
        </label>

        <span className="ml-auto flex items-center gap-1 text-sm">
          <select aria-label="Sort by" value={get('sort')} onChange={(e) => update({ sort: e.target.value })} className={filterClass}>
            <option value="name">Sort: name</option>
            <option value="onHand">Sort: on hand</option>
            <option value="reorderLevel">Sort: reorder level</option>
          </select>
          <Button
            variant="secondary"
            aria-label={get('dir') === 'asc' ? 'Ascending, click for descending' : 'Descending, click for ascending'}
            onClick={() => update({ dir: get('dir') === 'asc' ? 'desc' : 'asc' })}
          >
            {get('dir') === 'asc' ? '↑' : '↓'}
          </Button>
        </span>
        {hasFilters && (
          <Button
            variant="secondary"
            onClick={() => {
              clearTimeout(searchTimer.current)
              setSearchText('')
              setParams({}, { replace: true })
            }}
          >
            Clear
          </Button>
        )}
      </div>

      <ErrorBanner error={error} />
      <div className={loading ? 'opacity-60 transition-opacity' : 'transition-opacity'}>
        <Table
          head={['SKU', 'Name', 'Category', locationFilter ? `On hand at ${locationFilter.code}` : 'On hand', 'Reorder level', '']}
          empty={!loading && data && items.length === 0 && 'No items match these filters.'}
        >
          {items.map((item) => (
            <tr key={item.id} className="hover:bg-slate-50">
              <td className="px-4 py-2 font-mono text-xs">
                <Link to={`/items/${item.id}`} className="text-blue-700 hover:underline">
                  {item.sku}
                </Link>
              </td>
              <td className="px-4 py-2">{item.name}</td>
              <td className="px-4 py-2">{item.category.name}</td>
              <td className="px-4 py-2 font-mono">
                {locationFilter ? (
                  <>
                    {item.locationOnHand} <span className="text-xs text-slate-400">of {item.onHand}</span>
                  </>
                ) : (
                  item.onHand
                )}{' '}
                <span className="text-xs text-slate-400">{item.unit}</span>
              </td>
              <td className="px-4 py-2 font-mono">{item.reorderLevel}</td>
              <td className="space-x-1 px-4 py-2 text-right whitespace-nowrap">
                {item.lowStock && <Badge tone="red">Low</Badge>}
                {item.archived && <Badge tone="amber">Archived</Badge>}
              </td>
            </tr>
          ))}
        </Table>
      </div>

      {data && <Pagination data={data} onPage={(page) => update({ page: String(page) })} />}

      {creating && <ItemFormModal onClose={() => setCreating(false)} onSaved={(item) => navigate(`/items/${item.id}`)} />}
    </div>
  )
}

function Pagination({ data, onPage }) {
  const { total, page, pageSize, totalPages } = data
  const first = total === 0 ? 0 : (page - 1) * pageSize + 1
  const last = Math.min(page * pageSize, total)
  return (
    <div className="flex items-center justify-between text-sm text-slate-600">
      <span>
        {total === 0 ? 'No matches' : `Showing ${first}–${last} of ${total} item${total === 1 ? '' : 's'}`}
      </span>
      <span className="flex items-center gap-2">
        <Button variant="secondary" disabled={page <= 1} onClick={() => onPage(page - 1)}>
          Previous
        </Button>
        Page {Math.min(page, totalPages)} of {totalPages}
        <Button variant="secondary" disabled={page >= totalPages} onClick={() => onPage(page + 1)}>
          Next
        </Button>
      </span>
    </div>
  )
}
