import i18n from 'i18next'
import { initReactI18next } from 'react-i18next'

import en from './locales/en.json'
import es from './locales/es.json'
import km from './locales/km.json'
import ne from './locales/ne.json'

/** Each language is listed under its own name, so people can find theirs whatever the app is showing. */
export const LANGUAGES = [
  { code: 'en', name: 'English' },
  { code: 'es', name: 'Español' },
  { code: 'ne', name: 'नेपाली' },
  { code: 'km', name: 'ខ្មែរ' },
] as const

export type Language = (typeof LANGUAGES)[number]['code']

// English is the source of truth: a key missing from another catalog is a type error here.
const catalogs: Record<Language, typeof en> = { en, es, ne, km }

const STORAGE_KEY = 'jeva-language'

const asLanguage = (tag: string | null): Language | undefined =>
  LANGUAGES.find((l) => l.code === tag?.toLowerCase().split('-')[0])?.code

/** The language chosen on this device, else the first browser language we support, else English. */
function initialLanguage(): Language {
  return (
    asLanguage(localStorage.getItem(STORAGE_KEY)) ??
    navigator.languages.map(asLanguage).find((l) => l !== undefined) ??
    'en'
  )
}

export const currentLanguage = (): Language => asLanguage(i18n.language) ?? 'en'

export function setLanguage(language: Language) {
  localStorage.setItem(STORAGE_KEY, language)
  return i18n.changeLanguage(language)
}

function syncDocument() {
  document.documentElement.lang = currentLanguage()
  document.title = i18n.t('app.title')
}

i18n.on('languageChanged', syncDocument)

void i18n.use(initReactI18next).init({
  resources: Object.fromEntries(Object.entries(catalogs).map(([code, translation]) => [code, { translation }])),
  lng: initialLanguage(),
  fallbackLng: 'en',
  initAsync: false, // catalogs are bundled, so the first render is already translated
  interpolation: { escapeValue: false }, // React escapes
})

export default i18n
