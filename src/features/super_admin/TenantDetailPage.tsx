import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useParams } from 'react-router'
import { ArrowRight, Building2, CalendarClock, KeyRound, MapPin, Users, type LucideIcon } from 'lucide-react'
import { PageHeader, Card } from '@/components/PageHeader'
import { QueryState, EmptyState } from '@/components/States'
import { ConfirmDialog, Modal } from '@/components/ConfirmDialog'
import { Field } from '@/components/Field'
import { Select } from '@/components/Select'
import { Alert } from '@/components/Alert'
import { toast } from '@/components/Toast'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { pick } from '@/features/session/useMe'
import { toAppError } from '@/lib/errors'
import { formatDateLong, formatNumber } from '@/lib/format'
import { usePreferences } from '@/lib/preferences'
import { TenantStatusChip, RenewalText, SeatsBar } from './parts'
import { countryLabel, useChangePlan, usePlans, useSetTenantStatus, useTenantDetail, type TenantDetail } from './api'

function Stat({ icon: Icon, label, value }: { icon: LucideIcon; label: string; value: string }) {
  return (
    <div className="rounded-card border-bd flex items-center gap-3 border p-4">
      <span className="bg-tint text-brand grid size-10 shrink-0 place-items-center rounded-full">
        <Icon className="size-5" aria-hidden />
      </span>
      <div className="flex min-w-0 flex-col">
        <span className="text-tx2 text-[13px]">{label}</span>
        <b className="num text-xl font-semibold">{value}</b>
      </div>
    </div>
  )
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="border-bd flex flex-wrap items-center justify-between gap-2 border-b py-2.5 last:border-b-0">
      <dt className="text-tx2 text-[13px]">{label}</dt>
      <dd className="text-sm font-medium">{children}</dd>
    </div>
  )
}

function ChangePlanDialog({ d, onClose }: { d: TenantDetail; onClose: () => void }) {
  const { t } = useTranslation()
  const { lang } = usePreferences()
  const plans = usePlans()
  const change = useChangePlan()
  const [plan, setPlan] = useState(d.plan?.code ?? 'starter')
  const [seats, setSeats] = useState(String(d.subscription?.seats ?? d.plan?.max_employees ?? ''))
  const [error, setError] = useState<string | null>(null)
  const max = plans.data?.find((p) => p.code === plan)?.max_employees ?? null
  const n = Number(seats)
  const invalid = !/^\d+$/.test(seats) || n <= 0 || (max !== null && n > max)
  return (
    <Modal open onOpenChange={(o) => !o && onClose()} title={t('saDetailChangePlan')}>
      <form
        noValidate
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault()
          if (invalid) return setError(t('webSaSeatsRule', { max: max ?? '—' }))
          change.mutate(
            { tenant: d.tenant.id, plan, seats: n },
            {
              onSuccess: () => {
                toast.success(t('settingsSaved'))
                onClose()
              },
              onError: (err) => setError(t(toAppError(err).key)),
            },
          )
        }}
      >
        {error && <Alert>{error}</Alert>}
        <Field label={t('saColPlan')}>
          <Select value={plan} onChange={(e) => setPlan(e.target.value)} disabled={plans.isPending}>
            {(plans.data ?? []).map((p) => (
              <option key={p.code} value={p.code}>
                {pick(lang, p.name_ar, p.name_en)}
                {p.max_employees ? ` · ${t('webSaUpTo', { n: formatNumber(p.max_employees, lang) })}` : ''}
              </option>
            ))}
          </Select>
        </Field>
        <Field
          label={t('saDetailSeats')}
          hint={t('webSaSeatsUsed', { n: formatNumber(d.counts.employees, lang) })}
          error={error && invalid ? t('webSaSeatsRule', { max: max ?? '—' }) : undefined}
        >
          <Input inputMode="numeric" dir="ltr" value={seats} onChange={(e) => setSeats(e.target.value)} />
        </Field>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={onClose}>
            {t('commonCancel')}
          </Button>
          <Button type="submit" disabled={change.isPending}>
            {t('saDetailChangePlan')}
          </Button>
        </div>
      </form>
    </Modal>
  )
}

function Detail({ d }: { d: TenantDetail }) {
  const { t } = useTranslation()
  const { lang } = usePreferences()
  const setStatus = useSetTenantStatus()
  const [dialog, setDialog] = useState<'plan' | 'suspend' | 'activate' | null>(null)
  const tn = d.tenant
  const off = tn.status === 'suspended' || tn.status === 'cancelled'
  const date = (s: string | null | undefined) => (s ? formatDateLong(s, lang, tn.timezone) : '—')
  const last = d.usage.at(-1)
  const peak = d.usage.reduce((m, u) => Math.max(m, u.active), 0)

  return (
    <>
      <PageHeader
        title={
          <span className="flex flex-wrap items-center gap-3">
            {pick(lang, tn.name, tn.name_en)} <TenantStatusChip status={tn.status} />
          </span>
        }
        subtitle={
          <>
            <span dir="ltr">{tn.code}</span> · {countryLabel(t, tn.country)} · {tn.timezone} ·{' '}
            {t('webSaSince', { date: date(tn.created_at) })}
          </>
        }
        actions={
          <>
            <Button variant="outline" onClick={() => setDialog('plan')}>
              {t('saDetailChangePlan')}
            </Button>
            {off ? (
              <Button onClick={() => setDialog('activate')}>{t('saDetailActivate')}</Button>
            ) : (
              <Button variant="danger" onClick={() => setDialog('suspend')}>
                {t('saDetailSuspend')}
              </Button>
            )}
          </>
        }
      />
      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4" aria-label={t('webSaCounts')}>
        <Stat icon={Users} label={t('saColEmployees')} value={formatNumber(d.counts.employees, lang)} />
        <Stat icon={Building2} label={t('webSaBranches')} value={formatNumber(d.counts.branches, lang)} />
        <Stat icon={MapPin} label={t('webSaSites')} value={formatNumber(d.counts.sites, lang)} />
        <Stat icon={CalendarClock} label={t('webSaCheckins7d')} value={formatNumber(d.counts.check_ins_7d, lang)} />
      </section>
      <div className="grid items-start gap-5 lg:grid-cols-2">
        <Card title={t('webSaSubscription')}>
          <dl className="flex flex-col">
            <Row label={t('saColPlan')}>{d.plan ? pick(lang, d.plan.name_ar, d.plan.name_en) : '—'}</Row>
            <Row label={t('saDetailSeats')}>
              <SeatsBar used={d.counts.employees} seats={d.subscription?.seats ?? null} />
            </Row>
            <Row label={t('saColRenewal')}>
              <RenewalText
                status={tn.status}
                periodEnd={d.subscription?.current_period_end ?? null}
                trialEnds={tn.trial_ends_at}
              />
            </Row>
            <Row label={t('webSaPeriod')}>
              {date(d.subscription?.current_period_start)} – {date(d.subscription?.current_period_end)}
            </Row>
            <Row label={t('webSaBilling')}>
              {d.subscription?.provider === 'manual' ? t('webSaManual') : (d.subscription?.provider ?? '—')}
            </Row>
          </dl>
        </Card>
        <Card title={t('saDetailUsage')}>
          {d.usage.length === 0 ? (
            <EmptyState title={t('webSaNoUsage')} />
          ) : (
            <dl className="flex flex-col">
              <Row label={t('webSaUsageEmployees')}>{formatNumber(last?.employees ?? 0, lang)}</Row>
              <Row label={t('webSaUsageActive')}>{formatNumber(last?.active ?? 0, lang)}</Row>
              <Row label={t('webSaUsagePeak')}>{formatNumber(peak, lang)}</Row>
              <Row label={t('webSaUsageDays')}>{formatNumber(d.usage.length, lang)}</Row>
            </dl>
          )}
        </Card>
        <Card
          title={
            <span className="inline-flex items-center gap-2">
              <KeyRound className="text-brand size-4" aria-hidden />
              {t('saDetailGrants')}
            </span>
          }
          className="lg:col-span-2"
        >
          {d.support_grants.length === 0 ? (
            <p className="text-tx2 text-sm">{t('saDetailNoGrants')}</p>
          ) : (
            <ul className="divide-bd flex flex-col divide-y">
              {d.support_grants.map((g) => (
                <li key={g.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm">
                  <span className="flex flex-col">
                    <b className="font-semibold">{g.scope}</b>
                    {g.reason && <span className="text-tx2 text-xs">{g.reason}</span>}
                  </span>
                  <span className="text-tx2 text-xs">
                    {date(g.starts_at)} – {date(g.expires_at)}
                  </span>
                  <TenantStatusChip status={g.active ? 'active' : 'suspended'} size="sm" />
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
      {dialog === 'plan' && <ChangePlanDialog d={d} onClose={() => setDialog(null)} />}
      <ConfirmDialog
        open={dialog === 'suspend' || dialog === 'activate'}
        onOpenChange={(o) => !o && setDialog(null)}
        title={t(dialog === 'activate' ? 'saDetailActivate' : 'saDetailSuspend')}
        body={t(dialog === 'activate' ? 'webSaActivateBody' : 'webSaSuspendBody', {
          name: pick(lang, tn.name, tn.name_en),
        })}
        confirmLabel={t(dialog === 'activate' ? 'saDetailActivate' : 'saDetailSuspend')}
        danger={dialog === 'suspend'}
        note={dialog === 'suspend' ? 'required' : 'optional'}
        onConfirm={async (reason) => {
          try {
            await setStatus.mutateAsync({
              tenant: tn.id,
              status: dialog === 'activate' ? 'active' : 'suspended',
              reason,
            })
            toast.success(t('settingsSaved'))
          } catch (e) {
            toast.error(t(toAppError(e).key))
          }
        }}
      />
    </>
  )
}

export default function TenantDetailPage() {
  const { t } = useTranslation()
  const { id = '' } = useParams()
  const q = useTenantDetail(id)
  return (
    <>
      <Link to="/sa" className="text-brand inline-flex items-center gap-1.5 text-sm font-medium hover:underline">
        <ArrowRight className="size-4 ltr:rotate-180" aria-hidden /> {t('saTenantsTitle')}
      </Link>
      <QueryState query={q}>{(d) => <Detail d={d} />}</QueryState>
    </>
  )
}
