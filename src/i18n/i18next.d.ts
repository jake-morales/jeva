import 'i18next'
import type en from './locales/en.json'

// Makes t() keys and their autocomplete come from the English catalog.
declare module 'i18next' {
  interface CustomTypeOptions {
    resources: { translation: typeof en }
  }
}
