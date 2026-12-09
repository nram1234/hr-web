import {
  BarChart3,
  Briefcase,
  Building2,
  CalendarDays,
  Clock,
  CreditCard,
  LayoutGrid,
  SlidersHorizontal,
  Star,
  Users,
  Bell,
  ListChecks,
  Wallet,
  UserRound,
  type LucideIcon,
} from 'lucide-react'

export interface NavItem {
  to: string
  key: string
  icon: LucideIcon
  badge?: 'employees' | 'leaves' | 'tenants' | 'notifications'
  end?: boolean
}

export const HR_NAV: NavItem[] = [
  { to: '/hr', key: 'navOverview', icon: LayoutGrid, end: true },
  { to: '/hr/employees', key: 'navEmployees', icon: Users, badge: 'employees' },
  { to: '/hr/attendance', key: 'navAttendance', icon: Clock },
  { to: '/hr/leaves', key: 'navLeaves', icon: CalendarDays, badge: 'leaves' },
  { to: '/hr/projects', key: 'navProjects', icon: Briefcase },
  { to: '/hr/evaluations', key: 'navEvaluations', icon: Star },
  { to: '/hr/reports', key: 'navReports', icon: BarChart3 },
  { to: '/hr/payroll', key: 'navSalaries', icon: Wallet },
  { to: '/hr/settings', key: 'navSettings', icon: SlidersHorizontal },
]

export const SA_NAV: NavItem[] = [
  { to: '/sa', key: 'navTenants', icon: Building2, badge: 'tenants', end: true },
  { to: '/sa/plans', key: 'navPlans', icon: CreditCard },
]

export const ME_NAV: NavItem[] = [
  { to: '/me', key: 'webNavCheckIn', icon: Clock, end: true },
  { to: '/me/attendance', key: 'webNavMyLog', icon: ListChecks },
  { to: '/me/leaves', key: 'navLeaves', icon: CalendarDays },
  { to: '/me/timesheet', key: 'meNavTimesheet', icon: Briefcase },
  { to: '/me/evaluation', key: 'meNavEvaluation', icon: Star },
  { to: '/me/payslips', key: 'meNavPayslips', icon: Wallet },
  { to: '/me/notifications', key: 'webNavNotifications', icon: Bell, badge: 'notifications' },
  { to: '/me/account', key: 'webAccountTitle', icon: UserRound },
]
