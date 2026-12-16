import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ArrowLeft } from 'lucide-react'
import { useTranslation } from 'react-i18next'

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
  const { t } = useTranslation()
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
        title={t('reports.new')}
        description={t('newReport.description', { organization: profile?.organization?.name ?? t('common.yourOrganization') })}
        actions={
          <Button variant="ghost" asChild>
            <Link to="/reports">
              <ArrowLeft className="size-4" aria-hidden /> {t('nav.reports')}
            </Link>
          </Button>
        }
      />
      <form onSubmit={submit} className="max-w-xl space-y-6 px-5 py-8 md:px-8">
        <div className="grid gap-2">
          <Label htmlFor="title">{t('newReport.title')}</Label>
          <Input
            id="title"
            required
            maxLength={200}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder={t('newReport.titlePlaceholder')}
          />
          <p className="text-xs text-muted-foreground">{t('newReport.titleHint')}</p>
        </div>
        <div className="grid gap-2">
          <Label htmlFor="period">{t('newReport.period')}</Label>
          <Input
            id="period"
            required
            maxLength={50}
            value={period}
            onChange={(e) => setPeriod(e.target.value)}
            className="max-w-48"
          />
          <p className="text-xs text-muted-foreground">{t('newReport.periodHint')}</p>
        </div>
        <div className="flex gap-2">
          <Button type="submit" disabled={create.isPending || !title.trim() || !period.trim()}>
            {create.isPending ? t('newReport.submitting') : t('newReport.submit')}
          </Button>
          <Button type="button" variant="outline" onClick={() => navigate('/reports')}>
            {t('common.cancel')}
          </Button>
        </div>
      </form>
    </>
  )
}
