import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { ColumnDef } from '@tanstack/react-table'
import { Card } from '@/components/PageHeader'
import { Modal } from '@/components/ConfirmDialog'
import { DataTable } from '@/components/DataTable'
import { Field } from '@/components/Field'
import { Select } from '@/components/Select'
import { StatusChip } from '@/components/StatusChip'
import { Alert } from '@/components/Alert'
import { EmptyState } from '@/components/States'
import { toast } from '@/components/Toast'
import { Button } from '@/components/ui/button'
import { useSession } from '@/features/auth/AuthProvider'
import { pick } from '@/features/session/useMe'
import { toAppError } from '@/lib/errors'
import { usePreferences } from '@/lib/preferences'
import { GIVEN_ROLES, seesPay, singleApprover, useCompanyRoles, useSetRoles, type GivenRole, type RolePerson } from './roles'

/** الصلاحيات — who holds which role. The company admin changes them (never their own); HR and executives read (D29). */
export function RolesTab() {
  const { t } = useTranslation()
  const { lang } = usePreferences()
  const s = useSession()
  const admin = s.roles.includes('company_admin')
  const q = useCompanyRoles()
  const [editing, setEditing] = useState<RolePerson | 'new' | null>(null)
  const nameOf = (p: RolePerson) => pick(lang, p.full_name_ar, p.full_name_en)
  const people = q.data ?? []
  const alone = singleApprover(people)

  const columns: ColumnDef<RolePerson, unknown>[] = [
    {
      id: 'name',
      header: t('webRolesPerson'),
      cell: ({ row: { original: p } }) => (
        <div className="flex flex-col">
          <b className="font-semibold">
            {nameOf(p)}
            {p.employee_id === s.employeeId && <span className="text-tx3 font-normal"> ({t('webRolesYou')})</span>}
          </b>
          {p.job_title && <span className="text-tx3 text-xs">{p.job_title}</span>}
        </div>
      ),
    },
    {
      id: 'roles',
      header: t('webRolesCol'),
      cell: ({ row: { original: p } }) => (
        <span className="flex flex-wrap gap-1.5">
          {GIVEN_ROLES.filter((r) => p.roles.includes(r.role)).map((r) => (
            <span
              key={r.role}
              className="rounded-pill bg-tint text-brand inline-flex h-6 items-center px-2.5 text-xs whitespace-nowrap"
            >
              {t(r.key)}
            </span>
          ))}
        </span>
      ),
    },
    {
      id: 'status',
      header: t('webStatus'),
      cell: ({ row: { original: p } }) =>
        p.status === 'terminated' ? (
          <StatusChip tone="holiday" label={t('employeesStatusTerminated')} size="sm" />
        ) : (
          <StatusChip status={p.status} size="sm" />
        ),
    },
    ...(admin
      ? [
          {
            id: 'edit',
            header: () => <span className="sr-only">{t('commonEdit')}</span>,
            cell: ({ row: { original: p } }) =>
              p.employee_id === s.employeeId ? null : (
                <Button
                  size="sm"
                  variant="outline"
                  aria-label={`${t('commonEdit')} — ${nameOf(p)}`}
                  onClick={() => setEditing(p)}
                >
                  {t('commonEdit')}
                </Button>
              ),
          } satisfies ColumnDef<RolePerson, unknown>,
        ]
      : []),
  ]

  return (
    <Card
      title={t('webSettingsTabRoles')}
      actions={
        admin ? (
          <Button size="sm" disabled={!q.data} onClick={() => setEditing('new')}>
            {t('webRolesAdd')}
          </Button>
        ) : undefined
      }
    >
      <p className="text-tx2 -mt-1 text-sm">
        {t('webRolesIntro')}
        {!admin && ` ${t('webRolesReadOnly')}`}
      </p>
      {alone && (
        <Alert kind="warning">
          {t(alone.leaveCovered ? 'webRolesOnePay' : 'webRolesOneApprover', { name: nameOf(alone.person) })}
        </Alert>
      )}
      <DataTable
        caption={t('webSettingsTabRoles')}
        columns={columns}
        data={people.filter((p) => p.roles.length > 0)}
        rowId={(p) => p.employee_id}
        loading={q.isPending}
        error={q.error}
        onRetry={() => void q.refetch()}
        empty={<EmptyState title={t('webRolesEmpty')} />}
      />
      {editing && (
        <RolesDialog
          person={editing === 'new' ? null : editing}
          choices={people.filter(
            (p) =>
              p.has_account &&
              p.roles.length === 0 &&
              ['active', 'invited'].includes(p.status) &&
              p.employee_id !== s.employeeId,
          )}
          onClose={() => setEditing(null)}
        />
      )}
    </Card>
  )
}

function RolesDialog({
  person,
  choices,
  onClose,
}: {
  person: RolePerson | null
  choices: RolePerson[]
  onClose: () => void
}) {
  const { t } = useTranslation()
  const { lang } = usePreferences()
  const save = useSetRoles()
  const [picked, setPicked] = useState('')
  const [roles, setRoles] = useState<GivenRole[]>(person?.roles ?? [])
  const [error, setError] = useState<string | null>(null)
  const who = person ?? choices.find((c) => c.employee_id === picked) ?? null
  const name = who ? pick(lang, who.full_name_ar, who.full_name_en) : ''
  const before = person?.roles ?? []
  const changed = roles.length !== before.length || roles.some((r) => !before.includes(r))
  // someone suspended or gone can only lose roles
  const locked = !!person && !['active', 'invited'].includes(person.status)

  const submit = async () => {
    setError(null)
    try {
      await save.mutateAsync({ employee: who!.employee_id, roles })
      toast.success(t('webRolesSaved'))
      onClose()
    } catch (e) {
      setError(t(toAppError(e).key))
    }
  }

  return (
    <Modal
      open
      onOpenChange={(o) => !o && onClose()}
      title={person ? t('webRolesDialog', { name }) : t('webRolesAdd')}
    >
      {!person && choices.length === 0 ? (
        <EmptyState title={t('webRolesNobody')} />
      ) : (
        <form
          noValidate
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault()
            void submit()
          }}
        >
          {error && <Alert>{error}</Alert>}
          {!person && (
            <Field label={t('webRolesPerson')} hint={t('webRolesNoAccountNote')}>
              <Select value={picked} onChange={(e) => setPicked(e.target.value)}>
                <option value="">{t('webRolesPick')}</option>
                {choices.map((c) => (
                  <option key={c.employee_id} value={c.employee_id}>
                    {pick(lang, c.full_name_ar, c.full_name_en)}
                    {c.job_title ? ` · ${c.job_title}` : ''}
                  </option>
                ))}
              </Select>
            </Field>
          )}
          <fieldset>
            <legend className="mb-1 text-sm font-medium">{t('webRolesCol')}</legend>
            <ul className="divide-bd divide-y">
              {GIVEN_ROLES.map((r) => {
                const on = roles.includes(r.role)
                return (
                  <li key={r.role}>
                    <label className="flex cursor-pointer items-start gap-3 py-2.5 text-sm">
                      <input
                        type="checkbox"
                        className="accent-brand mt-0.5 size-4 shrink-0"
                        aria-label={t(r.key)}
                        aria-describedby={`role-${r.role}`}
                        checked={on}
                        disabled={locked && !before.includes(r.role)}
                        onChange={() => setRoles(on ? roles.filter((x) => x !== r.role) : [...roles, r.role])}
                      />
                      <span className="flex flex-col gap-0.5">
                        <b className="font-semibold">{t(r.key)}</b>
                        <span id={`role-${r.role}`} className="text-tx2 text-[13px]">
                          {t(r.desc)}
                        </span>
                      </span>
                    </label>
                  </li>
                )
              })}
            </ul>
          </fieldset>
          {who && seesPay(roles) && !seesPay(before) && (
            <Alert kind="warning">{t('webRolesPayWarn', { name })}</Alert>
          )}
          {person && roles.length === 0 && <Alert kind="warning">{t('webRolesRemoveAll', { name })}</Alert>}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={onClose}>
              {t('commonCancel')}
            </Button>
            <Button type="submit" disabled={!who || !changed || save.isPending}>
              {t('commonSave')}
            </Button>
          </div>
        </form>
      )}
    </Modal>
  )
}
