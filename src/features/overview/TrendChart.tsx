import { useTranslation } from 'react-i18next'
import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { formatNumber } from '@/lib/format'
import { usePreferences } from '@/lib/preferences'
import { trendSummary, type TrendDay } from './api'

/** Stacked on-time (navy/brand) vs late bars, plus a text summary for screen readers and print. */
export function TrendChart({ data }: { data: TrendDay[] }) {
  const { t } = useTranslation()
  const { lang } = usePreferences()
  const s = trendSummary(data)
  const rows = data.map((d) => ({ ...d, day: formatNumber(Number(d.date.slice(8)), lang) }))
  return (
    <div className="flex flex-col gap-3">
      <div aria-hidden className="h-[170px]" dir="ltr">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={lang === 'ar' ? [...rows].reverse() : rows} barCategoryGap="22%">
            <XAxis dataKey="day" tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: 'var(--tx2)' }} />
            <YAxis hide />
            <Tooltip
              cursor={{ fill: 'var(--sk)' }}
              contentStyle={{
                background: 'var(--sf)',
                border: '1px solid var(--bd)',
                borderRadius: 12,
                fontSize: 12,
                color: 'var(--tx)',
              }}
              formatter={(v, name) => [
                formatNumber(Number(v), lang),
                name === 'on_time' ? t('statusOnTime') : t('statusLate'),
              ]}
              labelFormatter={() => ''}
            />
            <Bar
              dataKey="on_time"
              stackId="a"
              fill="var(--br)"
              radius={[2, 2, 6, 6]}
              maxBarSize={34}
              isAnimationActive={false}
            />
            <Bar
              dataKey="late"
              stackId="a"
              fill="var(--lt)"
              radius={[6, 6, 2, 2]}
              maxBarSize={34}
              isAnimationActive={false}
            />
          </BarChart>
        </ResponsiveContainer>
      </div>
      <p className="text-tx2 text-[13px]">
        {s.days === 0
          ? t('commonEmpty')
          : t('overviewTrendSummary', {
              days: formatNumber(s.days, lang),
              onTime: formatNumber(s.onTime, lang),
              late: formatNumber(s.late, lang),
            })}
      </p>
    </div>
  )
}
