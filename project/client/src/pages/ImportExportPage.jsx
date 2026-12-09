import { useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { CircleCheck, Download, FileDown, FileSpreadsheet, FileUp, PackagePlus, Truck, Upload } from 'lucide-react'
import { toast } from 'sonner'
import { useAuth } from '../auth/AuthContext'
import { downloadFile, saveBlob, uploadCsv } from '../api/client'
import { Badge, Button, Card, ErrorBanner, PageHeader, Table } from '../components/ui'

// Goal 7: bulk import of items and receipts from CSV, each answered with a
// per-row report, and the stock position exported as CSV.

// Must match the server (express.text limit), so a big file fails here, fast.
const MAX_BYTES = 2 * 1024 * 1024

const IMPORTS = {
  items: {
    title: 'Import items',
    icon: PackagePlus,
    path: '/import/items',
    intro: 'Creates new items. Existing SKUs are reported, never changed; categories must already exist.',
    columns: [
      ['sku', 'Required. Letters, digits, dots, dashes or underscores; stored in capitals'],
      ['name', 'Required'],
      ['description', 'Optional'],
      ['unit', 'Required. each, box, pack, pair, kg, g, l, ml or m'],
      ['reorder_level', 'Required. A whole number, 0 or more'],
      ['category', 'Required. The name of an existing category'],
    ],
    template: 'sku,name,description,unit,reorder_level,category\r\nHM-016,Claw hammer,"16 oz, fibreglass handle",each,5,Tools\r\n',
    noun: 'item',
  },
  receipts: {
    title: 'Import receipts',
    icon: Truck,
    path: '/import/receipts',
    intro: 'Records one receipt per row, as if entered by hand: by you, now, into the ledger.',
    columns: [
      ['sku', 'Required. An existing, active item'],
      ['location', 'Required. A location code, e.g. WH1'],
      ['quantity', 'Required. A whole number above 0'],
      ['note', 'Optional, e.g. a delivery or PO number'],
    ],
    template: 'sku,location,quantity,note\r\nHM-016,WH1,24,PO 4411\r\n',
    noun: 'receipt',
  },
}

const plural = (n, noun) => `${n} ${noun}${n === 1 ? '' : 's'}`

function Report({ report, noun }) {
  const failed = report.rows.filter((r) => r.status === 'failed')
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2 text-sm" role="status">
        <Badge tone="green" icon={CircleCheck}>
          {plural(report.imported, noun)} imported
        </Badge>
        {report.failed > 0 && <Badge tone="red">{report.failed} failed</Badge>}
        <span className="text-base-content/60">of {plural(report.total, 'row')}</span>
        {report.imported > 0 && (
          <Link to="/items" className="link link-primary ml-auto text-sm">
            View items
          </Link>
        )}
      </div>
      {failed.length > 0 && (
        <>
          <p className="text-sm text-base-content/70">
            These rows were not imported. Fix them and import just these rows again; the rest are already in.
          </p>
          <Table head={['Line', 'SKU', 'Why it failed']}>
            {failed.map((row) => (
              <tr key={row.line}>
                <td className="tabular-nums">{row.line}</td>
                <td className="font-mono text-xs">{row.sku || '—'}</td>
                <td>
                  <ul className="flex flex-col gap-0.5">
                    {row.errors.map((e, i) => (
                      <li key={i}>
                        {e.field && <span className="font-medium">{e.field}: </span>}
                        {e.message}
                      </li>
                    ))}
                  </ul>
                </td>
              </tr>
            ))}
          </Table>
        </>
      )}
    </div>
  )
}

function ImportCard({ kind }) {
  const spec = IMPORTS[kind]
  const inputRef = useRef(null)
  const [file, setFile] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const [report, setReport] = useState(null)

  const choose = (e) => {
    setFile(e.target.files?.[0] ?? null)
    setError(null)
    setReport(null)
  }

  const run = async () => {
    if (!file) return
    if (file.size > MAX_BYTES) {
      setError(new Error('The file is larger than 2 MB. Split it into smaller files.'))
      return
    }
    setBusy(true)
    setError(null)
    setReport(null)
    try {
      const result = await uploadCsv(spec.path, file)
      setReport(result)
      if (result.failed === 0) toast.success(`${plural(result.imported, spec.noun)} imported`)
      else toast.warning(`${result.imported} imported, ${result.failed} failed: see the report`)
      // Same file again would import it twice: make the user pick it again.
      setFile(null)
      if (inputRef.current) inputRef.current.value = ''
    } catch (err) {
      // A file-level problem (e.g. wrong header): name what the server listed.
      const details = err.details?.map((d) => `${d.field}: ${d.message}`).join('; ')
      setError(new Error(details ? `${err.message} (${details})` : err.message))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card
      title={spec.title}
      icon={spec.icon}
      actions={
        <Button
          variant="ghost"
          icon={FileDown}
          onClick={() => saveBlob(new Blob([spec.template], { type: 'text/csv' }), `${kind}-template.csv`)}
        >
          Template
        </Button>
      }
    >
      <p className="text-sm text-base-content/70">{spec.intro}</p>
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
        {spec.columns.map(([name, desc]) => (
          <div key={name} className="contents">
            <dt className="font-mono text-xs leading-5">{name}</dt>
            <dd className="text-base-content/70">{desc}</dd>
          </div>
        ))}
      </dl>
      <p className="text-xs text-base-content/50">
        First row is the header, in any order and any case. Up to 5,000 rows or 2 MB per file. Valid rows are imported even
        when others fail.
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <input
          ref={inputRef}
          type="file"
          accept=".csv,text/csv"
          onChange={choose}
          aria-label={`CSV file for ${spec.title.toLowerCase()}`}
          className="file-input file-input-sm min-w-0 flex-1"
        />
        <Button icon={Upload} onClick={run} loading={busy} disabled={!file}>
          Import
        </Button>
      </div>
      <ErrorBanner error={error} />
      {report && <Report report={report} noun={spec.noun} />}
    </Card>
  )
}

function ExportCard() {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)

  const run = async () => {
    setBusy(true)
    setError(null)
    try {
      await downloadFile('/export/stock', 'stock-position.csv')
    } catch (err) {
      setError(err)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card title="Export stock position" icon={FileSpreadsheet}>
      <p className="text-sm text-base-content/70">
        Every item&rsquo;s on-hand quantity by location, as of now: one row per item and location holding stock. An item
        with none anywhere is listed once with 0; archived items appear only while they still hold stock.
      </p>
      <p className="font-mono text-xs text-base-content/60">sku, name, category, unit, location_code, location_name, on_hand, archived</p>
      <div>
        <Button icon={Download} onClick={run} loading={busy}>
          Download CSV
        </Button>
      </div>
      <ErrorBanner error={error} />
    </Card>
  )
}

export default function ImportExportPage() {
  const { user } = useAuth()
  const isManager = user.role === 'manager'
  const noLocations = !isManager && !(user.assignedLocations?.length > 0)

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title="Import & export"
        subtitle={isManager ? 'Bring items and deliveries in from a spreadsheet, or take the stock position out.' : 'Record deliveries from a spreadsheet, or take the stock position out.'}
      />
      {noLocations && (
        <div role="alert" className="alert alert-warning alert-soft text-sm">
          <FileUp className="size-5" />
          You aren&rsquo;t assigned to a location yet, so every receipt row would be refused. Ask a manager to assign you.
        </div>
      )}
      {/* Two independent columns, so a long import report in one card doesn't
          stretch its neighbour or push the export card down. */}
      {isManager ? (
        <div className="grid items-start gap-5 xl:grid-cols-2">
          <div className="flex flex-col gap-5">
            <ImportCard kind="receipts" />
            <ExportCard />
          </div>
          <ImportCard kind="items" />
        </div>
      ) : (
        <div className="grid items-start gap-5 xl:grid-cols-2">
          <ImportCard kind="receipts" />
          <ExportCard />
        </div>
      )}
    </div>
  )
}
