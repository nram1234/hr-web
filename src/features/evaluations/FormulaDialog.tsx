import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Modal } from '@/components/ConfirmDialog'
import { Select } from '@/components/Select'
import { LoadingBlock } from '@/components/States'
import { toast } from '@/components/Toast'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useMe } from '@/features/session/useMe'
import { toAppError } from '@/lib/errors'
import { useCriteria, useSaveFormula, type Criterion } from './api'
import { asWeights, DEFAULT_WEIGHTS, GROUPS, weightsTotal, type Group, type Weights } from './logic'

/** Company admin: group weights (tenant settings, used by new cycles) + criteria. */
export function FormulaDialog({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation()
  const me = useMe()
  const criteria = useCriteria()
  const save = useSaveFormula()
  const initial = me.data?.tenant?.settings?.evaluation_weights
  const [weights, setWeights] = useState<Weights>(() => (initial ? asWeights(initial) : DEFAULT_WEIGHTS))
  const [rows, setRows] = useState<Criterion[] | null>(null)
  const list = rows ?? criteria.data ?? []
  const total = weightsTotal(weights)
  const setRow = (id: string, patch: Partial<Criterion>) =>
    setRows(list.map((c) => (c.id === id ? { ...c, ...patch } : c)))
  const valid = total === 100 && list.every((c) => c.name_ar.trim() && c.weight >= 0 && c.weight <= 100)

  const submit = async () => {
    try {
      await save.mutateAsync({ weights, criteria: rows ?? [] })
      toast.success(t('commonSaved'))
      onClose()
    } catch (e) {
      toast.error(t(toAppError(e).key))
    }
  }

  return (
    <Modal open onOpenChange={(v) => !v && onClose()} title={t('evFormulaDialog')} wide>
      <div className="grid gap-3 sm:grid-cols-4">
        {GROUPS.map((g) => (
          <label key={g} className="flex flex-col gap-1.5">
            <span className="text-tx2 text-[13px] font-medium">{t(`evGroup_${g}`)} %</span>
            <Input
              type="number"
              min={0}
              max={100}
              value={weights[g]}
              onChange={(e) => setWeights((w) => ({ ...w, [g]: Number(e.target.value) || 0 }))}
            />
          </label>
        ))}
      </div>
      <p role="status" className={total === 100 ? 'text-ok-tx text-sm' : 'text-absent-tx text-sm'}>
        {total === 100 ? t('evWeightsOk') : t('evWeightsTotal', { n: total })}
      </p>
      <h3 className="font-display text-base font-semibold">{t('evCriteriaTitle')}</h3>
      {criteria.isPending ? (
        <LoadingBlock rows={3} />
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-sm">
            <thead className="text-tx2 text-xs">
              <tr>
                <th className="py-2 text-start font-medium">{t('evCriterionName')}</th>
                <th className="py-2 text-start font-medium">{t('evCriterionGroup')}</th>
                <th className="py-2 text-start font-medium">{t('evCriterionWeight')}</th>
                <th className="py-2 text-start font-medium">{t('evCriterionKind')}</th>
                <th className="py-2 text-start font-medium">{t('evCriterionActive')}</th>
              </tr>
            </thead>
            <tbody>
              {list.map((c) => (
                <tr key={c.id}>
                  <td className="py-1.5 pe-2">
                    <Input
                      aria-label={t('evCriterionName')}
                      value={c.name_ar}
                      onChange={(e) => setRow(c.id, { name_ar: e.target.value })}
                      className="h-9"
                    />
                  </td>
                  <td className="py-1.5 pe-2">
                    <Select
                      aria-label={t('evCriterionGroup')}
                      value={c.criteria_group}
                      onChange={(e) => setRow(c.id, { criteria_group: e.target.value as Group })}
                      className="h-9"
                    >
                      {GROUPS.map((g) => (
                        <option key={g} value={g}>
                          {t(`evGroup_${g}`)}
                        </option>
                      ))}
                    </Select>
                  </td>
                  <td className="py-1.5 pe-2">
                    <Input
                      aria-label={t('evCriterionWeight')}
                      type="number"
                      min={0}
                      max={100}
                      value={c.weight}
                      onChange={(e) => setRow(c.id, { weight: Number(e.target.value) || 0 })}
                      className="h-9 w-24"
                    />
                  </td>
                  <td className="py-1.5 pe-2">
                    <Select
                      aria-label={t('evCriterionKind')}
                      value={c.kind}
                      onChange={(e) => setRow(c.id, { kind: e.target.value as 'auto' | 'manual' })}
                      className="h-9"
                    >
                      <option value="manual">{t('evKind_manual')}</option>
                      <option value="auto">{t('evKind_auto')}</option>
                    </Select>
                  </td>
                  <td className="py-1.5">
                    <input
                      type="checkbox"
                      aria-label={`${t('evCriterionActive')} · ${c.name_ar}`}
                      checked={c.active}
                      onChange={(e) => setRow(c.id, { active: e.target.checked })}
                      className="accent-brand size-4"
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Button
        variant="link"
        size="sm"
        className="self-start px-0"
        onClick={() =>
          setRows([
            ...list,
            {
              id: `new-${list.length}-${Date.now()}`,
              name_ar: '',
              name_en: null,
              criteria_group: 'kpis',
              weight: 100,
              kind: 'manual',
              sort_order: list.length + 1,
              active: true,
            },
          ])
        }
      >
        {t('evAddCriterion')}
      </Button>
      <p className="text-tx3 text-xs">{t('evAutoHint')}</p>
      <div className="flex justify-end gap-2">
        <Button variant="ghost" onClick={onClose}>
          {t('commonCancel')}
        </Button>
        <Button disabled={!valid || save.isPending} onClick={() => void submit()}>
          {t('commonSave')}
        </Button>
      </div>
    </Modal>
  )
}
