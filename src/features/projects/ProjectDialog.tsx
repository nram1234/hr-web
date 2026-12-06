import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Trash2 } from 'lucide-react'
import { Modal } from '@/components/ConfirmDialog'
import { Field } from '@/components/Field'
import { Select, Segmented } from '@/components/Select'
import { StatusChip } from '@/components/StatusChip'
import { LoadingBlock } from '@/components/States'
import { toast } from '@/components/Toast'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useDirectory, type Person } from '@/features/org/useDirectory'
import { pick } from '@/features/session/useMe'
import { toAppError } from '@/lib/errors'
import { formatDateShort, formatNumber } from '@/lib/format'
import { usePreferences } from '@/lib/preferences'
import {
  useMemberMutations,
  useProjectDetail,
  useSaveProject,
  useTaskMutations,
  type ProjectInput,
  type ProjectRow,
} from './api'
import { PROJECT_STATUSES } from './logic'

type Tab = 'details' | 'members' | 'tasks'

/** Create / edit a project; members (role, allocation) and tasks once it exists. */
export function ProjectDialog({
  project,
  today,
  canEdit,
  onClose,
}: {
  project: ProjectRow | null
  today: string
  canEdit: boolean
  onClose: () => void
}) {
  const { t } = useTranslation()
  const [id, setId] = useState<string | null>(project?.id ?? null)
  const [tab, setTab] = useState<Tab>('details')
  const title = id ? (project?.name ?? t('prjEditTitle')) : t('prjNewTitle')
  return (
    <Modal open onOpenChange={(v) => !v && onClose()} title={title} wide>
      {id && (
        <Segmented<Tab>
          label={title}
          value={tab}
          onChange={setTab}
          options={[
            { value: 'details', label: t('prjTabDetails') },
            { value: 'members', label: t('prjTabMembers') },
            { value: 'tasks', label: t('prjTabTasks') },
          ]}
        />
      )}
      {tab === 'details' && (
        <DetailsForm
          project={project}
          id={id}
          canEdit={canEdit}
          onSaved={(newId) => {
            if (!id) {
              setId(newId)
              setTab('members')
            } else onClose()
          }}
          onCancel={onClose}
        />
      )}
      {tab === 'members' && id && <Members projectId={id} today={today} canEdit={canEdit} />}
      {tab === 'tasks' && id && <Tasks projectId={id} canEdit={canEdit} />}
    </Modal>
  )
}

function DetailsForm({
  project,
  id,
  canEdit,
  onSaved,
  onCancel,
}: {
  project: ProjectRow | null
  id: string | null
  canEdit: boolean
  onSaved: (id: string) => void
  onCancel: () => void
}) {
  const { t } = useTranslation()
  const { lang } = usePreferences()
  const dir = useDirectory()
  const save = useSaveProject()
  const [f, setF] = useState({
    name: project?.name ?? '',
    client_name: project?.client_name ?? '',
    manager_id: project?.manager_id ?? '',
    start_date: project?.start_date ?? '',
    end_date: project?.end_date ?? '',
    hours_budget: project?.hours_budget?.toString() ?? '',
    status: project?.status ?? 'active',
  })
  const [error, setError] = useState<string | null>(null)
  const set = (k: keyof typeof f) => (v: string) => setF((s) => ({ ...s, [k]: v }))

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!f.name.trim()) return setError(t('prjErrName'))
    if (f.start_date && f.end_date && f.end_date < f.start_date) return setError(t('errEndBeforeStart'))
    const budget = f.hours_budget.trim() ? Number(f.hours_budget) : null
    if (budget !== null && (!Number.isFinite(budget) || budget < 0)) return setError(t('prjErrBudget'))
    setError(null)
    const input: ProjectInput = {
      name: f.name.trim(),
      client_name: f.client_name.trim() || null,
      manager_id: f.manager_id || null,
      start_date: f.start_date || null,
      end_date: f.end_date || null,
      hours_budget: budget,
      status: f.status,
    }
    try {
      const saved = await save.mutateAsync({ id, input })
      toast.success(t('commonSaved'))
      onSaved(saved)
    } catch (err) {
      setError(t(toAppError(err).key))
    }
  }

  return (
    <form onSubmit={(e) => void submit(e)} className="flex flex-col gap-4" noValidate>
      <fieldset disabled={!canEdit} className="grid gap-4 sm:grid-cols-2">
        <Field label={t('prjFieldName')}>
          <Input value={f.name} onChange={(e) => set('name')(e.target.value)} required />
        </Field>
        <Field label={t('prjFieldClient')}>
          <Input value={f.client_name} onChange={(e) => set('client_name')(e.target.value)} />
        </Field>
        <Field label={t('prjFieldManager')}>
          <Select value={f.manager_id} onChange={(e) => set('manager_id')(e.target.value)}>
            <option value="">{t('prjNoManager')}</option>
            {(dir.data?.people ?? [])
              .filter((p) => p.status !== 'terminated')
              .map((p) => (
                <option key={p.id} value={p.id}>
                  {pick(lang, p.full_name_ar, p.full_name_en)}
                </option>
              ))}
          </Select>
        </Field>
        <Field label={t('prjFieldStatus')}>
          <Select value={f.status} onChange={(e) => set('status')(e.target.value)}>
            {PROJECT_STATUSES.map((s) => (
              <option key={s} value={s}>
                {t(`prjStatus_${s}`)}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={t('prjFieldStart')}>
          <Input type="date" value={f.start_date} onChange={(e) => set('start_date')(e.target.value)} />
        </Field>
        <Field label={t('prjFieldEnd')}>
          <Input type="date" value={f.end_date} onChange={(e) => set('end_date')(e.target.value)} />
        </Field>
        <Field label={t('prjFieldBudget')} hint={t('prjFieldBudgetHint')}>
          <Input
            type="number"
            min={0}
            inputMode="numeric"
            value={f.hours_budget}
            onChange={(e) => set('hours_budget')(e.target.value)}
          />
        </Field>
      </fieldset>
      {error && (
        <p role="alert" className="text-absent-tx text-sm">
          {error}
        </p>
      )}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" onClick={onCancel}>
          {canEdit ? t('commonCancel') : t('commonClose')}
        </Button>
        {canEdit && (
          <Button type="submit" disabled={save.isPending}>
            {id ? t('commonSave') : t('prjCreate')}
          </Button>
        )}
      </div>
    </form>
  )
}

function Members({ projectId, today, canEdit }: { projectId: string; today: string; canEdit: boolean }) {
  const { t } = useTranslation()
  const { lang } = usePreferences()
  const detail = useProjectDetail(projectId)
  const dir = useDirectory()
  const { add, update, remove } = useMemberMutations(projectId)
  const [who, setWho] = useState('')
  const [role, setRole] = useState('')
  const [alloc, setAlloc] = useState('100')
  if (detail.isPending) return <LoadingBlock rows={3} />
  const members = detail.data?.members ?? []
  const active = members.filter((m) => !m.left_on || m.left_on >= today)
  const inProject = new Set(members.map((m) => m.employee_id))
  const name = (id: string) => {
    const p = dir.data?.byId.get(id)
    return pick(lang, p?.full_name_ar, p?.full_name_en) || '—'
  }
  const fail = (e: unknown) => toast.error(t(toAppError(e).key))

  const onAdd = async (e: FormEvent) => {
    e.preventDefault()
    const pct = Number(alloc)
    if (!who || !Number.isInteger(pct) || pct < 0 || pct > 100) return
    try {
      await add.mutateAsync({ employee_id: who, role: role.trim() || null, allocation_pct: pct, joined_on: today })
      setWho('')
      setRole('')
      setAlloc('100')
    } catch (err) {
      fail(err)
    }
  }

  return (
    <div className="flex flex-col gap-4">
      {active.length === 0 ? (
        <p className="text-tx2 text-sm">{t('prjNoMembers')}</p>
      ) : (
        <table className="w-full text-sm">
          <thead className="text-tx2 text-xs">
            <tr>
              <th className="py-2 text-start font-medium">{t('prjColMember')}</th>
              <th className="py-2 text-start font-medium">{t('prjColRole')}</th>
              <th className="py-2 text-start font-medium">{t('prjColAllocation')}</th>
              <th className="py-2 text-start font-medium">{t('prjColSince')}</th>
              {canEdit && <th className="w-24" />}
            </tr>
          </thead>
          <tbody className="divide-bd divide-y">
            {active.map((m) => (
              <tr key={m.id}>
                <td className="py-2 font-medium">{name(m.employee_id)}</td>
                <td className="text-tx2 py-2">{m.role ?? '—'}</td>
                <td className="num py-2">
                  {canEdit ? (
                    <Input
                      type="number"
                      min={0}
                      max={100}
                      aria-label={t('prjColAllocation')}
                      defaultValue={m.allocation_pct}
                      className="h-9 w-20"
                      onBlur={(e) => {
                        const v = Number(e.target.value)
                        if (Number.isInteger(v) && v >= 0 && v <= 100 && v !== m.allocation_pct)
                          update.mutate({ id: m.id, patch: { allocation_pct: v } }, { onError: fail })
                      }}
                    />
                  ) : (
                    `${formatNumber(m.allocation_pct, lang)}%`
                  )}
                </td>
                <td className="text-tx2 py-2">{m.joined_on ? formatDateShort(m.joined_on, lang) : '—'}</td>
                {canEdit && (
                  <td className="py-2 text-end">
                    <Button
                      variant="ghost"
                      size="sm"
                      aria-label={t('prjEndMembership', { name: name(m.employee_id) })}
                      onClick={() =>
                        // keep history (timesheets reference the project): end the membership instead of deleting
                        m.joined_on === today
                          ? remove.mutate(m.id, { onError: fail })
                          : update.mutate({ id: m.id, patch: { left_on: today } }, { onError: fail })
                      }
                    >
                      <Trash2 aria-hidden />
                    </Button>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {canEdit && (
        <form onSubmit={(e) => void onAdd(e)} className="grid items-end gap-3 sm:grid-cols-[2fr_1.5fr_1fr_auto]">
          <Field label={t('prjAddMember')}>
            <Select value={who} onChange={(e) => setWho(e.target.value)}>
              <option value="">{t('prjPickEmployee')}</option>
              {(dir.data?.people ?? [])
                .filter((p: Person) => p.status !== 'terminated' && !inProject.has(p.id))
                .map((p) => (
                  <option key={p.id} value={p.id}>
                    {pick(lang, p.full_name_ar, p.full_name_en)}
                  </option>
                ))}
            </Select>
          </Field>
          <Field label={t('prjColRole')}>
            <Input value={role} onChange={(e) => setRole(e.target.value)} placeholder="Flutter Developer" />
          </Field>
          <Field label={t('prjColAllocation')}>
            <Input type="number" min={0} max={100} value={alloc} onChange={(e) => setAlloc(e.target.value)} />
          </Field>
          <Button type="submit" disabled={!who || add.isPending}>
            {t('commonAdd')}
          </Button>
        </form>
      )}
    </div>
  )
}

const TASK_TONE = { todo: 'holiday', in_progress: 'brand', done: 'ok', cancelled: 'holiday' } as const

function Tasks({ projectId, canEdit }: { projectId: string; canEdit: boolean }) {
  const { t } = useTranslation()
  const { lang } = usePreferences()
  const detail = useProjectDetail(projectId)
  const dir = useDirectory()
  const { add, setStatus } = useTaskMutations(projectId)
  const [title, setTitle] = useState('')
  const [assignee, setAssignee] = useState('')
  const [due, setDue] = useState('')
  if (detail.isPending) return <LoadingBlock rows={3} />
  const tasks = detail.data?.tasks ?? []
  const memberIds = new Set((detail.data?.members ?? []).filter((m) => !m.left_on).map((m) => m.employee_id))
  const fail = (e: unknown) => toast.error(t(toAppError(e).key))

  const onAdd = async (e: FormEvent) => {
    e.preventDefault()
    if (!title.trim()) return
    try {
      await add.mutateAsync({ title: title.trim(), assignee_id: assignee || null, due_date: due || null })
      setTitle('')
      setAssignee('')
      setDue('')
    } catch (err) {
      fail(err)
    }
  }

  return (
    <div className="flex flex-col gap-4">
      {tasks.length === 0 ? (
        <p className="text-tx2 text-sm">{t('prjNoTasks')}</p>
      ) : (
        <ul className="divide-bd flex flex-col divide-y">
          {tasks.map((tk) => {
            const p = tk.assignee_id ? dir.data?.byId.get(tk.assignee_id) : undefined
            const tone = TASK_TONE[tk.status as keyof typeof TASK_TONE] ?? 'holiday'
            return (
              <li key={tk.id} className="flex flex-wrap items-center justify-between gap-3 py-2.5">
                <div className="flex min-w-0 flex-col">
                  <span className={tk.status === 'done' ? 'text-tx2 line-through' : 'font-medium'}>{tk.title}</span>
                  <span className="text-tx3 text-xs">
                    {[
                      p ? pick(lang, p.full_name_ar, p.full_name_en) : null,
                      tk.due_date ? formatDateShort(tk.due_date, lang) : null,
                    ]
                      .filter(Boolean)
                      .join(' · ') || '—'}
                  </span>
                </div>
                {canEdit ? (
                  <Select
                    aria-label={t('prjTaskStatus', { title: tk.title })}
                    value={tk.status}
                    onChange={(e) => setStatus.mutate({ id: tk.id, status: e.target.value }, { onError: fail })}
                    className="h-9 w-36"
                  >
                    {(['todo', 'in_progress', 'done', 'cancelled'] as const).map((s) => (
                      <option key={s} value={s}>
                        {t(`prjTask_${s}`)}
                      </option>
                    ))}
                  </Select>
                ) : (
                  <StatusChip tone={tone} label={t(`prjTask_${tk.status}`)} size="sm" />
                )}
              </li>
            )
          })}
        </ul>
      )}
      {canEdit && (
        <form onSubmit={(e) => void onAdd(e)} className="grid items-end gap-3 sm:grid-cols-[2fr_1.5fr_1fr_auto]">
          <Field label={t('prjNewTask')}>
            <Input value={title} onChange={(e) => setTitle(e.target.value)} />
          </Field>
          <Field label={t('prjTaskAssignee')}>
            <Select value={assignee} onChange={(e) => setAssignee(e.target.value)}>
              <option value="">—</option>
              {(dir.data?.people ?? [])
                .filter((p) => memberIds.has(p.id))
                .map((p) => (
                  <option key={p.id} value={p.id}>
                    {pick(lang, p.full_name_ar, p.full_name_en)}
                  </option>
                ))}
            </Select>
          </Field>
          <Field label={t('prjTaskDue')}>
            <Input type="date" value={due} onChange={(e) => setDue(e.target.value)} />
          </Field>
          <Button type="submit" disabled={!title.trim() || add.isPending}>
            {t('commonAdd')}
          </Button>
        </form>
      )}
    </div>
  )
}
