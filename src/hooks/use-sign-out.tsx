import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { useAuth } from '@/lib/auth'
import { flushOpenDrafts, hasUnsentText } from '@/lib/report-draft'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'

/** Signs out, but first sends any unsent report text, and warns if some has to stay on this device. */
export function useSignOut() {
  const { t } = useTranslation()
  const { session, signOut } = useAuth()
  const [warning, setWarning] = useState(false)
  const [busy, setBusy] = useState(false)

  const requestSignOut = async () => {
    if (busy) return
    setBusy(true)
    try {
      await flushOpenDrafts()
      if (session && hasUnsentText(session.user.id)) setWarning(true)
      else await signOut()
    } finally {
      setBusy(false)
    }
  }

  const dialog = (
    <Dialog open={warning} onOpenChange={setWarning}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('signOutWarning.title')}</DialogTitle>
          <DialogDescription>{t('signOutWarning.body')}</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={() => void signOut()}>
            {t('signOutWarning.confirm')}
          </Button>
          <Button onClick={() => setWarning(false)}>{t('signOutWarning.stay')}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )

  return { requestSignOut, signingOut: busy, dialog }
}
