import i18n, { currentLanguage, type Language } from '@/i18n'

// Chromium ships no Nepali or Khmer date data (Intl silently answers in English), so those dates are
// assembled here and relative times come from the catalogs. Dates stay in the Gregorian calendar.
const NE_MONTHS = ['जनवरी', 'फेब्रुअरी', 'मार्च', 'अप्रिल', 'मे', 'जुन', 'जुलाई', 'अगस्ट', 'सेप्टेम्बर', 'अक्टोबर', 'नोभेम्बर', 'डिसेम्बर']
const KM_MONTHS = ['មករា', 'កុម្ភៈ', 'មីនា', 'មេសា', 'ឧសភា', 'មិថុនា', 'កក្កដា', 'សីហា', 'កញ្ញា', 'តុលា', 'វិច្ឆិកា', 'ធ្នូ']

/** Languages Intl can't be trusted with. Any language not listed here uses Intl. */
const MANUAL_DATES: Partial<Record<Language, (d: Date) => string>> = {
  ne: (d) => `${d.getFullYear()} ${NE_MONTHS[d.getMonth()]} ${d.getDate()}`,
  km: (d) => `${d.getDate()} ${KM_MONTHS[d.getMonth()]} ${d.getFullYear()}`,
}

const DATE: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short', year: 'numeric' }
const DATE_TIME: Intl.DateTimeFormatOptions = { ...DATE, hour: 'numeric', minute: '2-digit' }

const formatters = new Map<string, Intl.DateTimeFormat>()
function intlFormat(language: string, withTime: boolean, date: Date) {
  const key = `${language}:${withTime}`
  let f = formatters.get(key)
  if (!f) formatters.set(key, (f = new Intl.DateTimeFormat(language, withTime ? DATE_TIME : DATE)))
  return f.format(date)
}

function format(iso: string | null | undefined, withTime: boolean) {
  if (!iso) return ''
  const d = new Date(iso)
  const language = currentLanguage()
  const manual = MANUAL_DATES[language]
  if (!manual) return intlFormat(language, withTime, d)
  const date = manual(d)
  return withTime ? `${date}, ${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}` : date
}

export const formatDate = (iso: string | null | undefined) => format(iso, false)
export const formatDateTime = (iso: string | null | undefined) => format(iso, true)

export function timeAgo(iso: string | null | undefined, now = Date.now()) {
  if (!iso) return ''
  const seconds = (now - new Date(iso).getTime()) / 1000
  if (seconds < 60) return i18n.t('time.justNow')
  if (seconds < 3600) return i18n.t('time.minutesAgo', { count: Math.round(seconds / 60) })
  if (seconds < 86400) return i18n.t('time.hoursAgo', { count: Math.round(seconds / 3600) })
  const days = Math.round(seconds / 86400)
  if (days === 1) return i18n.t('time.yesterday')
  if (seconds < 86400 * 30) return i18n.t('time.daysAgo', { count: days })
  return formatDate(iso)
}

/** "3 days", "5 hours", "under an hour" */
export function formatDuration(ms: number) {
  const h = ms / 3_600_000
  if (h < 1) return i18n.t('time.underAnHour')
  if (h < 48) return i18n.t('time.hours', { count: Math.round(h) })
  return i18n.t('time.days', { count: Math.round(h / 24) })
}

export function formatBytes(bytes: number | null | undefined) {
  if (!bytes) return ''
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`
}
