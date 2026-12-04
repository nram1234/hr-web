import { Button } from '@/components/ui/button'

export function App() {
  return (
    <main className="bg-bg grid min-h-dvh place-items-center p-8">
      <section className="rounded-card-lg bg-brand text-on-brand w-full max-w-md p-8">
        <h1 className="text-2xl font-bold">نظام الموارد البشرية</h1>
        <p className="mt-2 text-sm opacity-80">
          تطبيق الويب — <span className="num">2026</span>
        </p>
        <Button className="mt-6 w-full" size="lg">
          ابدأ
        </Button>
      </section>
    </main>
  )
}
