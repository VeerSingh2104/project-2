import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../auth/AuthContext'
import { useApi } from '../hooks/useApi'
import ItemFormModal from '../components/ItemFormModal'
import { Button, ErrorBanner, PageHeader, Table } from '../components/ui'

// Basic list for now. Module 4 adds server-side search, filters, sorting,
// pagination and on-hand quantities.
export default function ItemsPage() {
  const { isManager } = useAuth()
  const navigate = useNavigate()
  const [showArchived, setShowArchived] = useState(false)
  const [creating, setCreating] = useState(false)
  const { data, error, loading } = useApi(`/items?archived=${showArchived}`)
  const items = data?.items || []

  return (
    <div>
      <PageHeader title="Items">
        <Button variant="secondary" onClick={() => setShowArchived((v) => !v)}>
          {showArchived ? 'Show active' : 'Show archived'}
        </Button>
        {isManager && <Button onClick={() => setCreating(true)}>New item</Button>}
      </PageHeader>

      <ErrorBanner error={error} />
      <Table
        head={['SKU', 'Name', 'Category', 'Unit', 'Reorder level']}
        empty={!loading && items.length === 0 && (showArchived ? 'No archived items.' : 'No items yet.')}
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
            <td className="px-4 py-2">{item.unit}</td>
            <td className="px-4 py-2">{item.reorderLevel}</td>
          </tr>
        ))}
      </Table>

      {creating && (
        <ItemFormModal onClose={() => setCreating(false)} onSaved={(item) => navigate(`/items/${item.id}`)} />
      )}
    </div>
  )
}
