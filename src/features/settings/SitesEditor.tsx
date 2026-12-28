import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Building2, PauseCircle, Store } from 'lucide-react'
import { Card } from '@/components/PageHeader'
import { Field } from '@/components/Field'
import { MapCard } from '@/components/MapCard'
import { Select } from '@/components/Select'
import { QueryState } from '@/components/States'
import { Switch, SwitchRow } from '@/components/Switch'
import { toast } from '@/components/Toast'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useOrgFilters } from '@/features/org/useOrg'
import { pick } from '@/features/session/useMe'
import { toAppError } from '@/lib/errors'
import { formatNumber } from '@/lib/format'
import { usePreferences } from '@/lib/preferences'
import { cn } from '@/lib/utils'
import {
  clampRadius,
  METHODS,
  NEW_BRANCH,
  newSite,
  RADIUS,
  siteErrors,
  SITE_KINDS,
  useGeofenceDefaults,
  useSaveSite,
  useSiteAdmin,
  type Method,
  type SiteDraft,
} from './api'

const KIND_KEY = { branch: 'settingsSiteBranch', client: 'settingsSiteClient', other: 'settingsSiteOther' } as const
const METHOD_KEY: Record<Method, string> = {
  gps: 'settingsMethodGps',
  qr: 'settingsMethodQr',
  wifi: 'settingsMethodWifi',
}

/** Sites & geofences: list + editor. `siteId` from the URL (`new` = create). */
export function SitesEditor({
  siteId,
  onSelect,
  readOnly,
}: {
  siteId: string | null
  onSelect: (id: string | null) => void
  readOnly: boolean
}) {
  const { t } = useTranslation()
  const { lang } = usePreferences()
  const q = useSiteAdmin()
  return (
    <QueryState query={q}>
      {(list) => {
        const creating = siteId === 'new'
        const selected = creating ? null : (list.find((s) => s.id === siteId) ?? list[0] ?? null)
        return (
          <div className="flex flex-wrap items-start gap-5">
            <Card
              className="w-full min-w-0 p-4 md:w-80 md:flex-none"
              title={t('settingsSites', { n: formatNumber(list.length, lang) })}
              actions={
                readOnly ? undefined : (
                  <Button size="sm" variant="ghost" onClick={() => onSelect('new')}>
                    {t('settingsAddSite')}
                  </Button>
                )
              }
            >
              <ul className="flex flex-col gap-1" aria-label={t('settingsTabSites')}>
                {list.map((s) => {
                  const on = s.id === selected?.id
                  const Icon = s.kind === 'branch' ? Building2 : Store
                  return (
                    <li key={s.id}>
                      <button
                        type="button"
                        aria-pressed={on}
                        onClick={() => onSelect(s.id)}
                        className={cn(
                          'rounded-control flex w-full items-center gap-2.5 p-2 text-start',
                          on ? 'bg-tint' : 'hover:bg-sunken',
                        )}
                      >
                        <span
                          aria-hidden
                          className={cn(
                            'rounded-field grid size-8 shrink-0 place-items-center',
                            on ? 'bg-brand text-on-brand' : 'bg-sunken text-tx2',
                          )}
                        >
                          <Icon className="size-4.5" />
                        </span>
                        <span className="flex min-w-0 flex-1 flex-col">
                          <b className="truncate text-sm font-semibold">{pick(lang, s.name_ar, s.name_en)}</b>
                          <span className="text-tx2 text-xs">
                            {t('settingsSiteMeta', { kind: t(KIND_KEY[s.kind]), r: formatNumber(s.radius_m, lang) })}
                          </span>
                        </span>
                        {!s.active && <PauseCircle aria-label={t('webSiteInactive')} className="text-tx3 size-4" />}
                      </button>
                    </li>
                  )
                })}
              </ul>
            </Card>
            {(selected || creating) && (
              <SiteForm
                key={selected?.id ?? 'new'}
                site={selected}
                near={list[0]}
                readOnly={readOnly}
                onDone={onSelect}
              />
            )}
          </div>
        )
      }}
    </QueryState>
  )
}

function SiteForm({
  site,
  near,
  readOnly,
  onDone,
}: {
  site: SiteDraft | null
  near?: SiteDraft
  readOnly: boolean
  onDone: (id: string | null) => void
}) {
  const { t } = useTranslation()
  const { lang } = usePreferences()
  const defaults = useGeofenceDefaults()
  const org = useOrgFilters()
  const save = useSaveSite()
  const [draft, setS] = useState<SiteDraft>(
    // the first site of a company is its own place, where office staff check in
    () => site ?? { ...newSite(defaults, near), ...(near ? {} : { kind: 'branch' as const }) },
  )
  const noBranches = org.data?.branches.length === 0
  const s = draft.kind === 'branch' && !draft.branch_id && noBranches ? { ...draft, branch_id: NEW_BRANCH } : draft
  const [coords, setCoords] = useState(() => ({ lat: s.lat.toFixed(6), lng: s.lng.toFixed(6) }))
  const [dirty, setDirty] = useState(false)
  const [tried, setTried] = useState(false)
  const set = (patch: Partial<SiteDraft>) => {
    setS((x) => ({ ...x, ...patch }))
    setDirty(true)
  }
  // the first site starts in the middle of a city: saving it there by mistake would keep everyone from checking in
  const [placed, setPlaced] = useState(!!site || !!near)
  const moveTo = (lat: number, lng: number) => {
    setPlaced(true)
    set({ lat, lng })
    setCoords({ lat: lat.toFixed(6), lng: lng.toFixed(6) })
  }
  // The map keeps the last valid centre while a coordinate is being typed.
  const [mapAt, setMapAt] = useState({ lat: s.lat, lng: s.lng })
  const okLat = Number.isFinite(s.lat) && Math.abs(s.lat) <= 90
  const okLng = Number.isFinite(s.lng) && Math.abs(s.lng) <= 180
  if (okLat && okLng && (mapAt.lat !== s.lat || mapAt.lng !== s.lng)) setMapAt({ lat: s.lat, lng: s.lng })
  const errors = siteErrors(s)
  if (!placed && !errors.coords) errors.coords = 'webSitePickPlace'
  const show = (k: keyof typeof errors) => (tried && errors[k] ? t(errors[k]!) : undefined)
  const policy = s.out_of_zone_policy ?? defaults.out_of_zone_policy
  const title = site ? pick(lang, site.name_ar, site.name_en) : t('webNewSite')

  const submit = async () => {
    setTried(true)
    if (Object.keys(errors).length) return
    try {
      const id = await save.mutateAsync(s)
      setDirty(false)
      toast.success(t('settingsSaved'))
      onDone(id)
    } catch (e) {
      toast.error(t(toAppError(e).key))
    }
  }

  return (
    <Card
      className="min-w-0 flex-[1_1_560px]"
      title={title}
      actions={
        readOnly ? undefined : (
          <span className="flex gap-2">
            {(dirty || !site) && (
              <Button variant="outline" size="sm" onClick={() => onDone(site?.id ?? null)}>
                {t('commonCancel')}
              </Button>
            )}
            <Button size="sm" disabled={(!dirty && !!site) || save.isPending} onClick={() => void submit()}>
              {t('commonSave')}
            </Button>
          </span>
        )
      }
    >
      <form
        className="grid gap-5 lg:grid-cols-2"
        onSubmit={(e) => {
          e.preventDefault()
          void submit()
        }}
      >
        <div className="flex flex-col gap-3">
          <MapCard
            label={t('webSiteMapA11y', { site: s.name_ar || '—', r: formatNumber(s.radius_m, lang) })}
            className="rounded-control h-80"
            zoom={17}
            circles={[{ id: 'c', lat: mapAt.lat, lng: mapAt.lng, radius: s.radius_m, label: s.name_ar }]}
            onPick={readOnly ? undefined : moveTo}
          />
          {!readOnly && <span className="text-tx2 text-xs">{t('webDragHint')}</span>}
          <label className="flex flex-col gap-1.5 text-sm font-medium">
            {t('settingsRadius', { r: formatNumber(s.radius_m, lang) })}
            <input
              type="range"
              min={RADIUS.min}
              max={RADIUS.max}
              step={RADIUS.step}
              value={s.radius_m}
              disabled={readOnly}
              onChange={(e) => set({ radius_m: clampRadius(Number(e.target.value)) })}
              aria-valuetext={t('commonMetersShort', { n: formatNumber(s.radius_m, lang) })}
              className="accent-brand w-full"
            />
            <span className="text-tx2 flex justify-between text-xs font-normal">
              <span>{t('commonMetersShort', { n: RADIUS.min })}</span>
              <span>{t('commonMetersShort', { n: RADIUS.max })}</span>
            </span>
          </label>
        </div>

        <div className="flex flex-col gap-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={t('settingsSiteName')} error={show('name_ar')}>
              <Input value={s.name_ar} disabled={readOnly} onChange={(e) => set({ name_ar: e.target.value })} />
            </Field>
            <Field label={`${t('settingsSiteName')} (EN)`}>
              <Input
                dir="ltr"
                value={s.name_en ?? ''}
                disabled={readOnly}
                onChange={(e) => set({ name_en: e.target.value })}
              />
            </Field>
            <Field label={t('settingsSiteKind')}>
              <Select
                value={s.kind}
                disabled={readOnly}
                onChange={(e) => set({ kind: e.target.value as SiteDraft['kind'] })}
              >
                {SITE_KINDS.map((k) => (
                  <option key={k} value={k}>
                    {t(KIND_KEY[k])}
                  </option>
                ))}
              </Select>
            </Field>
            {s.kind === 'branch' ? (
              <Field label={t('employeesColBranch')} error={show('branch_id')}>
                <Select
                  value={s.branch_id ?? ''}
                  disabled={readOnly}
                  onChange={(e) => set({ branch_id: e.target.value || null })}
                >
                  <option value="">—</option>
                  {(org.data?.branches ?? []).map((b) => (
                    <option key={b.id} value={b.id}>
                      {pick(lang, b.name_ar, b.name_en)}
                    </option>
                  ))}
                  <option value={NEW_BRANCH}>{t('webSiteNewBranch')}</option>
                </Select>
              </Field>
            ) : (
              <Field label={t('settingsSiteClientName')}>
                <Input
                  value={s.client_name ?? ''}
                  disabled={readOnly}
                  onChange={(e) => set({ client_name: e.target.value })}
                />
              </Field>
            )}
          </div>

          <fieldset className="flex flex-col gap-2">
            <legend className="mb-1.5 text-sm font-semibold">{t('settingsCoordinates')}</legend>
            <div className="grid gap-3 sm:grid-cols-2">
              {(['lat', 'lng'] as const).map((k) => (
                <Field
                  key={k}
                  label={t(k === 'lat' ? 'settingsLatitude' : 'settingsLongitude')}
                  error={k === 'lat' ? show('coords') : undefined}
                >
                  <Input
                    dir="ltr"
                    inputMode="decimal"
                    value={coords[k]}
                    disabled={readOnly}
                    onChange={(e) => {
                      setPlaced(true)
                      setCoords((c) => ({ ...c, [k]: e.target.value }))
                      set({ [k]: e.target.value.trim() === '' ? NaN : Number(e.target.value) })
                    }}
                  />
                </Field>
              ))}
            </div>
          </fieldset>

          <fieldset>
            <legend className="mb-1 text-sm font-semibold">{t('settingsMethods')}</legend>
            {METHODS.map((m) => {
              const on = s.allowed_methods.includes(m)
              const last = on && s.allowed_methods.length === 1
              return (
                <SwitchRow
                  key={m}
                  label={t(METHOD_KEY[m])}
                  checked={on}
                  disabled={readOnly || last}
                  onChange={(v) =>
                    set({ allowed_methods: v ? [...s.allowed_methods, m] : s.allowed_methods.filter((x) => x !== m) })
                  }
                />
              )
            })}
          </fieldset>

          <fieldset className="flex flex-col gap-1.5">
            <legend className="mb-1 text-sm font-semibold">{t('settingsOutOfZone')}</legend>
            {(['reject', 'exception'] as const).map((p) => (
              <label key={p} className="flex items-center gap-2 text-sm">
                <input
                  type="radio"
                  name="out_of_zone_policy"
                  className="accent-brand size-4"
                  checked={policy === p}
                  disabled={readOnly}
                  onChange={() => set({ out_of_zone_policy: p })}
                />
                {t(p === 'reject' ? 'settingsOutOfZoneReject' : 'settingsOutOfZoneException')}
              </label>
            ))}
            {s.out_of_zone_policy == null && <span className="text-tx3 text-xs">{t('webFollowsCompany')}</span>}
          </fieldset>

          <Field
            label={t('webSiteAccuracy')}
            error={show('accuracy')}
            hint={t('settingsAccuracyNote', { m: formatNumber(s.accuracy_limit_m ?? defaults.accuracy_limit_m, lang) })}
          >
            <Input
              type="number"
              inputMode="numeric"
              placeholder={String(defaults.accuracy_limit_m)}
              value={s.accuracy_limit_m ?? ''}
              disabled={readOnly}
              onChange={(e) => set({ accuracy_limit_m: e.target.value === '' ? null : Number(e.target.value) })}
            />
          </Field>

          <div className="flex items-center justify-between gap-3 text-sm">
            <span>{t('settingsSiteActive')}</span>
            <Switch
              label={t('settingsSiteActive')}
              checked={s.active}
              disabled={readOnly}
              onChange={(v) => set({ active: v })}
            />
          </div>
        </div>
      </form>
    </Card>
  )
}
