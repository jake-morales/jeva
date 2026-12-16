import { Languages } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { LANGUAGES, currentLanguage, setLanguage, type Language } from '@/i18n'
import { cn } from '@/lib/utils'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'

/** Shows the current language by name on every screen, signed in or not. */
export function LanguageSwitcher({ className }: { className?: string }) {
  const { t } = useTranslation()
  return (
    <Select value={currentLanguage()} onValueChange={(v) => void setLanguage(v as Language)}>
      <SelectTrigger className={cn('bg-background', className)} aria-label={t('language.label')}>
        <span className="flex items-center gap-2">
          <Languages className="size-4 text-muted-foreground" aria-hidden />
          <SelectValue />
        </span>
      </SelectTrigger>
      <SelectContent position="popper">
        {LANGUAGES.map((l) => (
          <SelectItem key={l.code} value={l.code} lang={l.code}>
            {l.name}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}
