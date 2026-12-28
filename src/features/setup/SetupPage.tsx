import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, Navigate } from 'react-router'
import { Alert } from '@/components/Alert'
import { Card, PageHeader } from '@/components/PageHeader'
import { QueryState } from '@/components/States'
import { StatusChip } from '@/components/StatusChip'
import { Button } from '@/components/ui/button'
import { useSession } from '@/features/auth/AuthProvider'
import { ImportDialog } from '@/features/employees/import/ImportDialog'
import { isHr, ROUTES } from '@/lib/auth'
import { formatNumber } from '@/lib/format'
import { usePreferences } from '@/lib/preferences'
import { useSetup, type Step, type StepKey } from './api'
import { LeaveSetDialog } from './LeaveSetDialog'

const TEXT: Record<StepKey, { title: string; body: string }> = {
  site: { title: 'webSetupSite', body: 'webSetupSiteBody' },
  shift: { title: 'webSetupShift', body: 'webSetupShiftBody' },
  departments: { title: 'webSetupDepartments', body: 'webSetupDepartmentsBody' },
  leaveTypes: { title: 'webSetupLeaveTypes', body: 'webSetupLeaveTypesBody' },
  holidays: { title: 'webSetupHolidays', body: 'webSetupHolidaysBody' },
  employees: { title: 'webSetupEmployees', body: 'webSetupEmployeesBody' },
}

/** Where a step is done and later reviewed. */
const place = (s: Step) =>
  ({
    site: s.done ? '/settings' : '/settings?site=new',
    shift: '/settings?tab=shifts',
    departments: '/settings?tab=departments',
    leaveTypes: '/settings?tab=leave_policies',
    holidays: '/leaves?tab=holidays',
    employees: '/employees',
  })[s.key]

/** Company setup: the steps from an empty company to a working one. HR only, order suggested, nothing locked. */
export default function SetupPage() {
  const { t } = useTranslation()
  const { lang } = usePreferences()
  const hr = isHr(useSession())
  const q = useSetup()
  const [dialog, setDialog] = useState<'leaveTypes' | 'employees' | null>(null)
  if (!hr) return <Navigate to={ROUTES.hr} replace />
  return (
    <>
      <PageHeader title={t('webSetupTitle')} subtitle={t('webSetupSubtitle')} />
      <QueryState query={q}>
        {({ steps, done, total, ready }) => {
          const next = steps.find((s) => !s.done && !s.optional)?.key
          return (
            <Card
              title={t('webSetupProgress', { done: formatNumber(done, lang), total: formatNumber(total, lang) })}
              className="max-w-3xl"
            >
              {ready && <Alert kind="success">{t('webSetupReady')}</Alert>}
              <ol className="divide-bd flex flex-col divide-y">
                {steps.map((s, i) => {
                  const title = t(TEXT[s.key].title)
                  const inDialog = !s.done && (s.key === 'leaveTypes' || s.key === 'employees')
                  const label = t(s.done ? 'webSetupReview' : 'webSetupStart')
                  const variant = s.key === next ? 'primary' : 'outline'
                  return (
                    <li key={s.key} className="flex flex-wrap items-center gap-x-4 gap-y-2.5 py-4">
                      <span className="num bg-tint text-brand grid size-8 shrink-0 place-items-center rounded-full text-sm font-semibold">
                        {formatNumber(i + 1, lang)}
                      </span>
                      <span className="flex min-w-0 flex-[1_1_260px] flex-col gap-0.5">
                        <span className="flex flex-wrap items-center gap-2">
                          <b className="text-sm font-semibold">{title}</b>
                          <StatusChip
                            size="sm"
                            tone={s.done ? 'ok' : s.optional ? 'holiday' : 'late'}
                            label={t(s.done ? 'webSetupDone' : s.optional ? 'commonOptional' : 'webSetupTodo')}
                          />
                        </span>
                        <span className="text-tx2 text-[13px] leading-relaxed">{t(TEXT[s.key].body)}</span>
                      </span>
                      {inDialog ? (
                        <Button
                          size="sm"
                          variant={variant}
                          aria-label={`${label} — ${title}`}
                          onClick={() => setDialog(s.key as 'leaveTypes' | 'employees')}
                        >
                          {label}
                        </Button>
                      ) : (
                        <Button size="sm" variant={variant} asChild>
                          <Link to={ROUTES.hr + place(s)} aria-label={`${label} — ${title}`}>
                            {label}
                          </Link>
                        </Button>
                      )}
                    </li>
                  )
                })}
              </ol>
            </Card>
          )
        }}
      </QueryState>
      {dialog === 'leaveTypes' && <LeaveSetDialog onClose={() => setDialog(null)} />}
      {dialog === 'employees' && <ImportDialog onClose={() => setDialog(null)} />}
    </>
  )
}
