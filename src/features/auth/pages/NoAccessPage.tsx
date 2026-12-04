import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import { useAuth } from '../AuthProvider'
import { AuthLayout } from '../AuthLayout'

export default function NoAccessPage() {
  const { t } = useTranslation()
  const { signOut } = useAuth()
  return (
    <AuthLayout title={t('commonNoAccessTitle')} intro={t('webNoAccessBody')}>
      <Button variant="outline" size="lg" className="w-full" onClick={() => void signOut()}>
        {t('commonSignOut')}
      </Button>
    </AuthLayout>
  )
}
