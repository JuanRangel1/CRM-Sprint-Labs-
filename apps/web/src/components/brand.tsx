import { cn } from '@/lib/utils';

/** Ícone SprintLabs usado como máscara: a cor vem do tema, não do PNG. */
export function BrandMark({ className }: { className?: string }) {
  return (
    <span
      aria-hidden
      className={cn('inline-block bg-current', className)}
      style={{
        maskImage: 'url(/brand/sprintlabs-icon.png)',
        WebkitMaskImage: 'url(/brand/sprintlabs-icon.png)',
        maskSize: 'contain',
        WebkitMaskSize: 'contain',
        maskRepeat: 'no-repeat',
        WebkitMaskRepeat: 'no-repeat',
        maskPosition: 'center',
        WebkitMaskPosition: 'center',
      }}
    />
  );
}

export function Brand({ className }: { className?: string }) {
  return (
    <div className={cn('flex items-center gap-2.5', className)}>
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary text-white shadow-sm shadow-teal-900/20">
        <BrandMark className="h-5 w-5" />
      </span>
      <span className="leading-none">
        <span className="block text-[15px] font-bold tracking-tight text-foreground">CRM Clínicas</span>
        <span className="mt-1 block text-[10px] font-semibold uppercase tracking-[0.14em] text-muted">SprintLabs</span>
      </span>
    </div>
  );
}
