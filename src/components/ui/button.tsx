import * as React from 'react'
import { Slot } from '@radix-ui/react-slot'
import { cva, type VariantProps } from 'class-variance-authority'
import { cn } from '@/lib/utils'

// Primary = coral fill + navy label (v2.1). Coral is never used as text.
const buttonVariants = cva(
  'inline-flex items-center justify-center gap-2 whitespace-nowrap font-display font-semibold transition-colors disabled:pointer-events-none disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-brand focus-visible:outline-offset-2 [&_svg]:size-4 [&_svg]:shrink-0',
  {
    variants: {
      variant: {
        primary: 'bg-cta text-on-cta hover:brightness-95',
        brand: 'bg-brand text-on-brand hover:bg-brand-pressed',
        outline: 'border border-bd2 bg-surface text-brand hover:bg-sunken',
        ghost: 'text-brand hover:bg-sunken',
        danger: 'bg-absent text-on-brand hover:brightness-95',
        link: 'text-brand underline-offset-4 hover:underline',
      },
      size: {
        sm: 'h-9 rounded-control px-3 text-sm',
        md: 'h-11 rounded-control px-4 text-sm',
        lg: 'h-14 rounded-card px-6 text-base',
        icon: 'size-10 rounded-control',
      },
    },
    defaultVariants: { variant: 'primary', size: 'md' },
  },
)

export interface ButtonProps extends React.ComponentProps<'button'>, VariantProps<typeof buttonVariants> {
  asChild?: boolean
}

export function Button({ className, variant, size, asChild = false, ...props }: ButtonProps) {
  const Comp = asChild ? Slot : 'button'
  return <Comp data-slot="button" className={cn(buttonVariants({ variant, size }), className)} {...props} />
}

export { buttonVariants }
