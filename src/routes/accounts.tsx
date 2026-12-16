import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { FunctionsHttpError } from '@supabase/supabase-js'
import { Check, Copy, Loader2, UserPlus } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { supabase } from '@/lib/supabase/client'
import { serverErrorMessage } from '@/lib/server-errors'
import { useAccounts, useOrganizations } from '@/lib/queries'
import type { AppRole } from '@/lib/status'
import { formatDate } from '@/lib/format'
import { PageHeader } from '@/components/app-shell'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'

export default function AccountsPage() {
  const { t } = useTranslation()
  const { data: accounts, isLoading, error } = useAccounts()

  return (
    <>
      <PageHeader
        title={t('accounts.title')}
        description={t('accounts.description')}
        actions={<CreateAccountDialog />}
      />
      <div className="px-5 py-6 md:px-8">
        {error ? (
          <p className="text-sm text-destructive" role="alert">
            {t('accounts.loadFailed', { message: serverErrorMessage(error.message) })}
          </p>
        ) : (
          <div className="overflow-hidden rounded-lg border border-border">
            <Table>
              <TableHeader className="bg-muted/50">
                <TableRow>
                  <TableHead>{t('accounts.name')}</TableHead>
                  <TableHead>{t('accounts.role')}</TableHead>
                  <TableHead>{t('accounts.organization')}</TableHead>
                  <TableHead className="text-right">{t('accounts.added')}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {isLoading &&
                  Array.from({ length: 4 }).map((_, i) => (
                    <TableRow key={i}>
                      <TableCell colSpan={4}>
                        <Skeleton className="h-5 w-full" />
                      </TableCell>
                    </TableRow>
                  ))}
                {accounts?.map((a) => (
                  <TableRow key={a.id}>
                    <TableCell>
                      <div className="font-medium">{a.full_name || '—'}</div>
                      <div className="text-xs text-muted-foreground">{a.email}</div>
                    </TableCell>
                    <TableCell>
                      <span className={a.role === 'partner' ? '' : 'font-medium text-primary'}>{t(`role.${a.role}`)}</span>
                    </TableCell>
                    <TableCell className="text-muted-foreground">{a.organization?.name ?? t('accounts.foundationStaff')}</TableCell>
                    <TableCell className="text-right whitespace-nowrap text-muted-foreground">{formatDate(a.created_at)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </div>
    </>
  )
}

function tempPassword() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789'
  const bytes = crypto.getRandomValues(new Uint8Array(14))
  return Array.from(bytes, (b) => alphabet[b % alphabet.length]).join('')
}

function CreateAccountDialog() {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  const [fullName, setFullName] = useState('')
  const [email, setEmail] = useState('')
  const [role, setRole] = useState<AppRole>('partner')
  const [orgId, setOrgId] = useState('')
  const [pending, setPending] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)
  const [created, setCreated] = useState<{ email: string; password: string } | null>(null)
  const [copied, setCopied] = useState(false)
  const { data: orgs } = useOrganizations()
  const qc = useQueryClient()

  const reset = () => {
    setFullName('')
    setEmail('')
    setRole('partner')
    setOrgId('')
    setFormError(null)
    setCreated(null)
    setCopied(false)
  }

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setPending(true)
    setFormError(null)
    const password = tempPassword()
    // Runs server-side in the admin-create-user Edge Function, which holds the secret key
    // and checks that the caller is an admin before creating anyone.
    const { error } = await supabase.functions.invoke('admin-create-user', {
      body: { email, full_name: fullName, role, organization_id: role === 'partner' ? orgId : null, password },
    })
    setPending(false)
    if (error) {
      let message = error.message
      if (error instanceof FunctionsHttpError) {
        const body = await error.context.json().catch(() => null)
        if (body?.error) message = body.error
      }
      setFormError(message)
      return
    }
    qc.invalidateQueries({ queryKey: ['accounts'] })
    toast.success(t('accounts.createdToast', { email }))
    setCreated({ email, password })
  }

  const copy = async () => {
    if (!created) return
    await navigator.clipboard.writeText(t('accounts.clipboard', created))
    setCopied(true)
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        setOpen(o)
        if (!o) reset()
      }}
    >
      <DialogTrigger asChild>
        <Button>
          <UserPlus className="size-4" aria-hidden /> {t('accounts.add')}
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        {created ? (
          <>
            <DialogHeader>
              <DialogTitle>{t('accounts.createdTitle')}</DialogTitle>
              <DialogDescription>{t('accounts.createdDescription')}</DialogDescription>
            </DialogHeader>
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 rounded-md border border-border bg-muted/40 p-3 text-sm">
              <dt className="text-muted-foreground">{t('accounts.email')}</dt>
              <dd className="break-all">{created.email}</dd>
              <dt className="text-muted-foreground">{t('accounts.password')}</dt>
              <dd className="font-mono">{created.password}</dd>
            </dl>
            <DialogFooter>
              <Button variant="outline" onClick={copy}>
                {copied ? <Check className="size-4" aria-hidden /> : <Copy className="size-4" aria-hidden />}
                {copied ? t('accounts.copied') : t('accounts.copy')}
              </Button>
              <Button onClick={() => setOpen(false)}>{t('accounts.done')}</Button>
            </DialogFooter>
          </>
        ) : (
          <form onSubmit={submit}>
            <DialogHeader>
              <DialogTitle>{t('accounts.add')}</DialogTitle>
              <DialogDescription>{t('accounts.addDescription')}</DialogDescription>
            </DialogHeader>
            <div className="my-5 grid gap-4">
              <div className="grid gap-2">
                <Label htmlFor="acc-name">{t('accounts.fullName')}</Label>
                <Input id="acc-name" required value={fullName} onChange={(e) => setFullName(e.target.value)} autoComplete="off" />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="acc-email">{t('accounts.email')}</Label>
                <Input id="acc-email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="off" />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="acc-role">{t('accounts.role')}</Label>
                <Select value={role} onValueChange={(v) => setRole(v as AppRole)}>
                  <SelectTrigger id="acc-role" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="partner">{t('accounts.roleOption.partner')}</SelectItem>
                    <SelectItem value="staff">{t('accounts.roleOption.staff')}</SelectItem>
                    <SelectItem value="admin">{t('accounts.roleOption.admin')}</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              {role === 'partner' && (
                <div className="grid gap-2">
                  <Label htmlFor="acc-org">{t('accounts.organization')}</Label>
                  <Select value={orgId} onValueChange={setOrgId}>
                    <SelectTrigger id="acc-org" className="w-full">
                      <SelectValue placeholder={t('accounts.chooseOrganization')} />
                    </SelectTrigger>
                    <SelectContent>
                      {orgs?.map((o) => (
                        <SelectItem key={o.id} value={o.id}>
                          {o.name}, {o.country}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}
              {formError && (
                <p className="text-sm text-destructive" role="alert">
                  {serverErrorMessage(formError)}
                </p>
              )}
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>
                {t('common.cancel')}
              </Button>
              <Button type="submit" disabled={pending || (role === 'partner' && !orgId)}>
                {pending && <Loader2 className="size-4 animate-spin" aria-hidden />}
                {t('accounts.create')}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  )
}
