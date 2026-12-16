import { Trans, useTranslation } from 'react-i18next'

import { statusEventKey, type ReportStatus } from '@/lib/status'

/** "Maya Gurung sent it for review". One whole sentence per event, so each language keeps its own word order. */
export function StatusEventText({ actor, from, to }: { actor?: string | null; from: ReportStatus | null; to: ReportStatus }) {
  const { t } = useTranslation()
  return (
    <span className="text-muted-foreground">
      <Trans
        t={t}
        i18nKey={statusEventKey(from, to)}
        values={{ name: actor ?? t('common.someone') }}
        components={{ actor: <span className="font-medium text-foreground" /> }}
      />
    </span>
  )
}
