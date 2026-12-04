import { useState, type ComponentProps } from 'react'
import { useTranslation } from 'react-i18next'
import { Eye, EyeOff } from 'lucide-react'
import { Input } from '@/components/ui/input'

export function PasswordInput(props: Omit<ComponentProps<'input'>, 'type'>) {
  const { t } = useTranslation()
  const [shown, setShown] = useState(false)
  return (
    <div className="relative">
      <Input {...props} type={shown ? 'text' : 'password'} className="pe-12" />
      <button
        type="button"
        onClick={() => setShown((v) => !v)}
        aria-label={t(shown ? 'authHidePassword' : 'authShowPassword')}
        aria-pressed={shown}
        className="rounded-field text-tx2 hover:bg-sunken absolute inset-y-0 end-2 my-auto grid size-9 place-items-center"
      >
        {shown ? <EyeOff className="size-5" aria-hidden /> : <Eye className="size-5" aria-hidden />}
      </button>
    </div>
  )
}
