import { Toaster as Sonner, toast } from 'sonner'
import { usePreferences } from '@/lib/preferences'

export function Toaster() {
  const { lang, theme } = usePreferences()
  return <Sonner dir={lang === 'ar' ? 'rtl' : 'ltr'} position="bottom-center" theme={theme} richColors closeButton />
}

export { toast }
