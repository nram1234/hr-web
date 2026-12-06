import i18n from 'i18next'
import { initReactI18next } from 'react-i18next'
import dashboardAr from '@/locales/dashboard.ar.json'
import dashboardEn from '@/locales/dashboard.en.json'
import webAr from '@/locales/ar.json'
import webEn from '@/locales/en.json'
import workAr from '@/locales/work.ar.json'
import workEn from '@/locales/work.en.json'
import { getPreferences, subscribePreferences, type Lang } from '@/lib/preferences'

export const resources = {
  ar: { translation: { ...dashboardAr, ...webAr, ...workAr } },
  en: { translation: { ...dashboardEn, ...webEn, ...workEn } },
} as const

export function applyDocumentLanguage(lang: Lang) {
  const html = document.documentElement
  html.lang = lang
  html.dir = lang === 'ar' ? 'rtl' : 'ltr'
}

void i18n.use(initReactI18next).init({
  resources,
  lng: getPreferences().lang,
  fallbackLng: 'ar',
  keySeparator: false,
  nsSeparator: false,
  interpolation: { escapeValue: false },
  returnNull: false,
})

applyDocumentLanguage(getPreferences().lang)
i18n.on('languageChanged', (lng) => applyDocumentLanguage(lng === 'en' ? 'en' : 'ar'))
subscribePreferences(() => {
  const { lang } = getPreferences()
  if (i18n.language !== lang) void i18n.changeLanguage(lang)
})

export default i18n
