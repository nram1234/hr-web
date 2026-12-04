import { useTranslation } from 'react-i18next'
import { AreaPlaceholder } from '@/components/AreaPlaceholder'

export default function MeHomePage() {
  const { t } = useTranslation()
  return <AreaPlaceholder title={t('webNavMyAttendance')} />
}
