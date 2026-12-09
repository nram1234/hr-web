import { useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { KeyRound, LogOut, MonitorSmartphone, Settings2, UserRound } from 'lucide-react'
import { PageHeader, Card } from '@/components/PageHeader'
import { Skeleton } from '@/components/States'
import { Button } from '@/components/ui/button'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { PreferencesControls } from '@/components/PreferencesControls'
import { toast } from '@/components/Toast'
import { useAuth, useSession } from '@/features/auth/AuthProvider'
import { useMe, pick, initials } from '@/features/session/useMe'
import { formatDateLong, formatTime } from '@/lib/format'
import { usePreferences } from '@/lib/preferences'
import { isSuperAdmin } from '@/lib/auth'
import { toAppError } from '@/lib/errors'
import { ChangePasswordForm } from './ChangePasswordForm'
import { signOutEverywhere, useAccountUser } from './api'

const ROLE_KEYS: Record<string, string> = {
  employee: 'webRoleEmployee',
  team_lead: 'webRoleTeamLead',
  project_manager: 'webRoleProjectManager',
  hr: 'webRoleHr',
  company_admin: 'webRoleCompanyAdmin',
  executive: 'webRoleExecutive',
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="border-bd flex flex-col gap-0.5 border-b py-3 last:border-b-0 sm:flex-row sm:items-center sm:gap-4">
      <dt className="text-tx2 text-[13px] sm:w-40 sm:shrink-0">{label}</dt>
      <dd className="min-w-0 text-sm font-medium break-words">{children}</dd>
    </div>
  )
}

function SectionTitle({ icon: Icon, children }: { icon: typeof KeyRound; children: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-2">
      <span className="bg-tint text-brand grid size-8 place-items-center rounded-full">
        <Icon className="size-4" aria-hidden />
      </span>
      {children}
    </span>
  )
}

/** My account: profile, password, sessions, preferences — same page in every area (/me, /hr, /sa). */
export default function AccountPage() {
  const { t } = useTranslation()
  const { lang } = usePreferences()
  const session = useSession()
  const { signOut } = useAuth()
  const me = useMe()
  const user = useAccountUser()
  const [confirmAll, setConfirmAll] = useState(false)
  const tz = me.data?.tenant?.timezone
  const name = me.data ? pick(lang, me.data.nameAr, me.data.nameEn) : ''
  const dept = me.data ? pick(lang, me.data.departmentAr, me.data.departmentEn) : ''
  const company = me.data?.tenant ? pick(lang, me.data.tenant.name, me.data.tenant.nameEn) : ''
  const roles = isSuperAdmin(session) ? [t('webRoleSuperAdmin')] : session.roles.map((r) => t(ROLE_KEYS[r] ?? r))
  const email = user.data?.email ?? session.email
  const last = user.data?.lastSignInAt

  return (
    <>
      <PageHeader title={t('webAccountTitle')} subtitle={t('webAccountSubtitle')} />
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <div className="flex min-w-0 flex-col gap-5">
          <Card title={<SectionTitle icon={UserRound}>{t('webAccountProfile')}</SectionTitle>}>
            {me.isPending ? (
              <div className="flex flex-col gap-3">
                <Skeleton className="h-14 w-full" />
                <Skeleton className="h-24 w-full" />
              </div>
            ) : (
              <>
                <div className="flex items-center gap-3">
                  <span
                    className="bg-brand text-on-brand font-display grid size-14 shrink-0 place-items-center rounded-full text-lg font-semibold"
                    aria-hidden
                  >
                    {initials(name || email || '?')}
                  </span>
                  <div className="min-w-0">
                    <p className="font-display truncate text-lg font-semibold">{name || email}</p>
                    {(me.data?.jobTitle || dept) && (
                      <p className="text-tx2 truncate text-sm">
                        {[me.data?.jobTitle, dept].filter(Boolean).join(' · ')}
                      </p>
                    )}
                  </div>
                </div>
                <dl className="flex flex-col">
                  {company && (
                    <Row label={t('webAccountCompany')}>
                      {company}{' '}
                      <span className="text-tx3 font-normal" dir="ltr">
                        ({me.data?.tenant?.code})
                      </span>
                    </Row>
                  )}
                  <Row label={t('webAccountEmail')}>
                    <span dir="ltr">{email ?? '—'}</span>
                    <p className="text-tx3 mt-0.5 text-xs font-normal">{t('webAccountEmailReadOnly')}</p>
                  </Row>
                  {user.data?.phone && (
                    <Row label={t('webAccountPhone')}>
                      <span dir="ltr">+{user.data.phone.replace(/^\+/, '')}</span>
                    </Row>
                  )}
                  <Row label={t('webAccountRoles')}>
                    <span className="flex flex-wrap gap-1.5">
                      {roles.map((r) => (
                        <span key={r} className="bg-tint text-brand rounded-pill px-2.5 py-0.5 text-xs font-semibold">
                          {r}
                        </span>
                      ))}
                    </span>
                  </Row>
                </dl>
                {session.employeeId && <p className="text-tx3 text-xs">{t('webAccountProfileHrNote')}</p>}
              </>
            )}
          </Card>

          <Card title={<SectionTitle icon={Settings2}>{t('webAccountPreferences')}</SectionTitle>}>
            <PreferencesControls />
          </Card>
        </div>

        <div className="flex min-w-0 flex-col gap-5">
          <Card title={<SectionTitle icon={KeyRound}>{t('webAccountChangePassword')}</SectionTitle>}>
            <p className="text-tx2 -mt-1 text-sm">{t('webAccountChangePasswordIntro')}</p>
            <ChangePasswordForm />
          </Card>

          <Card title={<SectionTitle icon={MonitorSmartphone}>{t('webAccountSessions')}</SectionTitle>}>
            <dl className="flex flex-col">
              <Row label={t('webAccountLastSignIn')}>
                {user.isPending ? (
                  <Skeleton className="h-4 w-40" />
                ) : last ? (
                  `${formatDateLong(last, lang, tz)} · ${formatTime(last, lang, tz)}`
                ) : (
                  '—'
                )}
              </Row>
            </dl>
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" onClick={() => void signOut()}>
                <LogOut aria-hidden /> {t('commonSignOut')}
              </Button>
              <Button variant="ghost" onClick={() => setConfirmAll(true)}>
                {t('webAccountSignOutEverywhere')}
              </Button>
            </div>
            <p className="text-tx3 text-xs">{t('webAccountSignOutEverywhereHint')}</p>
          </Card>
        </div>
      </div>

      <ConfirmDialog
        open={confirmAll}
        onOpenChange={setConfirmAll}
        title={t('webAccountSignOutEverywhere')}
        body={t('webAccountSignOutEverywhereConfirm')}
        confirmLabel={t('webAccountSignOutEverywhere')}
        danger
        onConfirm={async () => {
          try {
            await signOutEverywhere()
          } catch (e) {
            toast.error(t(toAppError(e).key))
          }
        }}
      />
    </>
  )
}
