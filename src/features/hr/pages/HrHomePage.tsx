import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { AreaPlaceholder } from '@/components/AreaPlaceholder'
import { useSession } from '@/features/auth/AuthProvider'
import { ROUTES } from '@/lib/auth'

export default function HrHomePage() {
  const { t } = useTranslation()
  const session = useSession()
  return (
    <AreaPlaceholder title={t('navOverview')}>
      {session.employeeId && (
        <Link to={ROUTES.me} className="text-brand self-start font-medium hover:underline">
          {t('webNavMyAttendance')}
        </Link>
      )}
    </AreaPlaceholder>
  )
}
