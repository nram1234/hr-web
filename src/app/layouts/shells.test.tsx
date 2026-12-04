import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { HrShell, SaShell } from './DashboardShell'
import { EmployeeShell } from './EmployeeShell'
import { renderWithProviders, hrSession, employeeSession, saSession, setLang } from '@/test/utils'
import { qk } from '@/lib/queryClient'
import type { Me } from '@/features/session/useMe'

const me: Me = {
  employeeId: 'e-hr',
  nameAr: 'هالة رمضان',
  nameEn: 'Hala Ramadan',
  jobTitle: 'HR Manager',
  departmentAr: 'الموارد البشرية',
  departmentEn: 'HR',
  workType: 'office',
  tenant: {
    id: 't1',
    name: 'نايل تك',
    nameEn: 'Nile Tech',
    code: 'NILE-TECH',
    timezone: 'Africa/Cairo',
    weekendDays: [5, 6],
    settings: {},
  },
}
const data = (s = hrSession): [readonly unknown[], unknown][] => [
  [qk('t1', 'me', s.userId), me],
  [qk('t1', 'nav-badges'), { employees: 168, leaves: 12 }],
  [qk('platform', 'me', s.userId), { ...me, tenant: null }],
  [qk('platform', 'nav-badges'), { tenants: 43 }],
]

afterEach(() => setLang('ar'))

test('HR shell: navy sidebar with all HR items, badges, company, active state', () => {
  renderWithProviders(<></>, {
    path: '/hr/employees',
    queryData: data(),
    routes: [{ path: '/hr', element: <HrShell />, children: [{ path: 'employees', element: <p>page</p> }] }],
  })
  const nav = screen.getAllByRole('navigation', { name: 'القائمة الرئيسية' })[0]!
  for (const label of ['نظرة عامة', 'الموظفين', 'الحضور', 'الإجازات', 'التقارير', 'الإعدادات']) {
    expect(within(nav).getByRole('link', { name: new RegExp(label) })).toBeInTheDocument()
  }
  expect(within(nav).getByRole('link', { name: /الموظفين/ })).toHaveAttribute('aria-current', 'page')
  expect(within(nav).getByText('168')).toBeInTheDocument()
  expect(within(nav).getByText('نايل تك')).toBeInTheDocument()
  expect(screen.getByRole('main')).toHaveTextContent('page')
})

test('HR shell in English', () => {
  setLang('en')
  renderWithProviders(<></>, {
    path: '/hr',
    queryData: data(),
    routes: [{ path: '/hr', element: <HrShell />, children: [{ index: true, element: <p>x</p> }] }],
  })
  const nav = screen.getAllByRole('navigation', { name: 'Main menu' })[0]!
  expect(within(nav).getByRole('link', { name: /Overview/ })).toHaveAttribute('aria-current', 'page')
  expect(within(nav).getByText('Nile Tech')).toBeInTheDocument()
})

test('account menu offers "my attendance" to HR and signs out', async () => {
  const signOut = vi.fn(async () => {})
  renderWithProviders(<></>, {
    path: '/hr',
    queryData: data(),
    signOut,
    routes: [{ path: '/hr', element: <HrShell />, children: [{ index: true, element: <p>x</p> }] }],
  })
  await userEvent.click(screen.getAllByRole('button', { name: 'قائمة الحساب' })[0]!)
  expect(await screen.findByRole('menuitem', { name: /حضوري/ })).toBeInTheDocument()
  await userEvent.click(screen.getByRole('menuitem', { name: /تسجيل الخروج/ }))
  expect(signOut).toHaveBeenCalled()
})

test('Super Admin shell shows the SA items only', () => {
  renderWithProviders(<></>, {
    session: saSession,
    path: '/sa',
    queryData: data(saSession),
    routes: [{ path: '/sa', element: <SaShell />, children: [{ index: true, element: <p>x</p> }] }],
  })
  const nav = screen.getAllByRole('navigation', { name: 'القائمة الرئيسية' })[0]!
  expect(within(nav).getByRole('link', { name: /الشركات/ })).toBeInTheDocument()
  expect(within(nav).queryByRole('link', { name: /الموظفين/ })).toBeNull()
  expect(within(nav).getByText('43')).toBeInTheDocument()
})

test('employee shell: navy top bar, portal nav, name + job', () => {
  renderWithProviders(<></>, {
    session: employeeSession,
    path: '/me',
    queryData: [
      [
        qk('t1', 'me', employeeSession.userId),
        { ...me, nameAr: 'أحمد سمير', jobTitle: 'Flutter Developer', departmentAr: 'الموبايل' },
      ],
    ],
    routes: [{ path: '/me', element: <EmployeeShell />, children: [{ index: true, element: <p>x</p> }] }],
  })
  const nav = screen.getAllByRole('navigation', { name: 'بوابة الموظف' })[0]!
  for (const l of ['الحضور', 'سجلّي', 'الإجازات', 'الإشعارات'])
    expect(within(nav).getByRole('link', { name: new RegExp(l) })).toBeInTheDocument()
  expect(screen.getByText('أحمد سمير')).toBeInTheDocument()
  expect(screen.getByText('Flutter Developer · الموبايل')).toBeInTheDocument()
})
