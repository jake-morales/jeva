import { useTranslation } from 'react-i18next'

import { useAuth } from '@/lib/auth'
import { JevaMark } from '@/components/jeva-mark'
import { LanguageSwitcher } from '@/components/language-switcher'
import { Button } from '@/components/ui/button'

/** Signed in, but no JEVA profile (no role assigned): the database grants nothing. */
export default function NoAccessPage() {
  const { t } = useTranslation()
  const { signOut, session } = useAuth()
  return (
    <div className="relative grid min-h-svh place-items-center px-5">
      <LanguageSwitcher className="absolute top-4 right-5" />
      <div className="max-w-sm text-center">
        <JevaMark className="text-2xl" />
        <h1 className="mt-6 text-lg font-semibold">{t('noAccess.title')}</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          {t('noAccess.body', { email: session?.user.email })}
        </p>
        <Button variant="outline" className="mt-6" onClick={signOut}>
          {t('common.signOut')}
        </Button>
      </div>
    </div>
  )
}
