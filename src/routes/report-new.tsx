import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ArrowLeft } from 'lucide-react'

import { useAuth } from '@/lib/auth'
import { useCreateReport } from '@/lib/queries'
import { PageHeader } from '@/components/app-shell'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'

function suggestedPeriod(d = new Date()) {
  return `${d.getFullYear()} Q${Math.floor(d.getMonth() / 3) + 1}`
}

export default function NewReportPage() {
  const { profile } = useAuth()
  const [title, setTitle] = useState('')
  const [period, setPeriod] = useState(suggestedPeriod())
  const create = useCreateReport()
  const navigate = useNavigate()

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    create.mutate({ title, period }, { onSuccess: (id) => navigate(`/reports/${id}`, { replace: true }) })
  }

  return (
    <>
      <PageHeader
        title="New report"
        description={`For ${profile?.organization?.name ?? 'your organization'}. You’ll attach the files on the next screen.`}
        actions={
          <Button variant="ghost" asChild>
            <Link to="/reports">
              <ArrowLeft className="size-4" aria-hidden /> Reports
            </Link>
          </Button>
        }
      />
      <form onSubmit={submit} className="max-w-xl space-y-6 px-5 py-8 md:px-8">
        <div className="grid gap-2">
          <Label htmlFor="title">Report title</Label>
          <Input
            id="title"
            required
            maxLength={200}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g. Mobile Eye Camp — Far West Province"
          />
          <p className="text-xs text-muted-foreground">Use the program or grant name your foundation contact knows.</p>
        </div>
        <div className="grid gap-2">
          <Label htmlFor="period">Reporting period</Label>
          <Input
            id="period"
            required
            maxLength={50}
            value={period}
            onChange={(e) => setPeriod(e.target.value)}
            className="max-w-48"
          />
          <p className="text-xs text-muted-foreground">For example 2026 Q3, 2026 H1 or FY2026.</p>
        </div>
        <div className="flex gap-2">
          <Button type="submit" disabled={create.isPending || !title.trim() || !period.trim()}>
            {create.isPending ? 'Creating…' : 'Create and attach files'}
          </Button>
          <Button type="button" variant="outline" onClick={() => navigate('/reports')}>
            Cancel
          </Button>
        </div>
      </form>
    </>
  )
}
