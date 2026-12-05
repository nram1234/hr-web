import { useEffect } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { useSession } from '@/features/auth/AuthProvider'
import { qk } from '@/lib/queryClient'
import { ROUTES } from '@/lib/auth'

export interface Notification {
  id: string
  type: string
  title_ar: string
  title_en: string | null
  body_ar: string | null
  body_en: string | null
  data: { route?: string; [k: string]: unknown } | null
  read_at: string | null
  created_at: string
}

/** Mobile deep links (`data.route`) → web routes under /me. Unknown → no link. */
const ROUTE_MAP: Record<string, string> = {
  '/': ROUTES.me,
  '/home': ROUTES.me,
  '/attendance': `${ROUTES.me}/attendance`,
  '/leaves': `${ROUTES.me}/leaves`,
  '/notifications': `${ROUTES.me}/notifications`,
}
export function webRoute(n: Pick<Notification, 'data'>): string | null {
  const r = n.data?.route
  if (typeof r !== 'string') return null
  if (r.startsWith(`${ROUTES.me}`)) return r
  return ROUTE_MAP[r.split('?')[0]!] ?? null
}

export function useNotifications() {
  const s = useSession()
  return useQuery({
    queryKey: qk(s.tenantId ?? '', 'notifications', s.userId),
    enabled: !!s.userId,
    queryFn: async (): Promise<Notification[]> => {
      const { data, error } = await supabase
        .from('notifications')
        .select('id, type, title_ar, title_en, body_ar, body_en, data, read_at, created_at')
        .order('created_at', { ascending: false })
        .limit(100)
      if (error) throw error
      return (data ?? []) as Notification[]
    },
  })
}

/** Unread count for the top-bar badge; kept live through Realtime (RLS: own rows only). Channel disposed on unmount. */
export function useUnreadCount(): number {
  const s = useSession()
  const qc = useQueryClient()
  const key = qk(s.tenantId ?? '', 'notifications-unread', s.userId)
  const q = useQuery({
    queryKey: key,
    enabled: !!s.userId,
    queryFn: async () => {
      const { count, error } = await supabase
        .from('notifications')
        .select('id', { count: 'exact', head: true })
        .is('read_at', null)
      if (error) throw error
      return count ?? 0
    },
  })
  const tenant = s.tenantId ?? ''
  const user = s.userId
  useEffect(() => {
    if (!user) return
    const ch = supabase
      .channel(`notifications:${user}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'notifications', filter: `user_id=eq.${user}` },
        () => {
          void qc.invalidateQueries({ queryKey: qk(tenant, 'notifications-unread', user) })
          void qc.invalidateQueries({ queryKey: qk(tenant, 'notifications', user) })
        },
      )
      .subscribe()
    return () => {
      void supabase.removeChannel(ch)
    }
  }, [qc, tenant, user])
  return q.data ?? 0
}

export function useMarkRead() {
  const s = useSession()
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (ids: string[] | 'all') => {
      let q = supabase.from('notifications').update({ read_at: new Date().toISOString() }).is('read_at', null)
      if (ids !== 'all') q = q.in('id', ids)
      const { error } = await q
      if (error) throw error
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: qk(s.tenantId ?? '', 'notifications', s.userId) })
      void qc.invalidateQueries({ queryKey: qk(s.tenantId ?? '', 'notifications-unread', s.userId) })
    },
  })
}

export type Group = 'today' | 'week' | 'older'
export function groupOf(createdAt: string, today: string, timeZone: string): Group {
  const day = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(
    new Date(createdAt),
  )
  if (day === today) return 'today'
  const diff = (Date.parse(`${today}T00:00:00Z`) - Date.parse(`${day}T00:00:00Z`)) / 86_400_000
  return diff < 7 ? 'week' : 'older'
}
