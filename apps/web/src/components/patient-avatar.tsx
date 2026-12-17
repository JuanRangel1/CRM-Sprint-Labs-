import { avatarColor, initials } from '@/lib/patient';
import { cn } from '@/lib/utils';

export function PatientAvatar({ name, className }: { name: string; className?: string }) {
  return (
    <span
      aria-hidden
      className={cn('flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-sm font-bold text-white', className)}
      style={{ background: avatarColor(name) }}
    >
      {initials(name)}
    </span>
  );
}
