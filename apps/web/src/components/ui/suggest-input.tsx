'use client';

import { ChevronDown } from 'lucide-react';
import { useId, useState } from 'react';
import { cn } from '@/lib/utils';
import { Input } from './form';

const norm = (s: string) => s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();

/**
 * Campo de texto com sugestões (combobox ARIA com lista). Aceita qualquer texto: as sugestões
 * só ajudam a manter a grafia uniforme. Setas navegam, Enter escolhe a destacada, Esc fecha.
 */
export function SuggestInput({
  value,
  onChange,
  suggestions,
  invalid,
  ...props
}: Omit<React.InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'> & {
  value: string;
  onChange: (v: string) => void;
  suggestions: readonly string[];
  invalid?: boolean;
}) {
  const uid = useId();
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);

  const q = norm(value.trim());
  // Se o texto já é exatamente uma sugestão, mostra a lista inteira (para quem quer trocar).
  const exact = suggestions.some((s) => norm(s) === q);
  const items = suggestions.filter((s) => !q || exact || norm(s).includes(q)).slice(0, 8);

  function pick(v: string) {
    onChange(v);
    setOpen(false);
    setActive(-1);
  }

  return (
    <div className="relative">
      <Input
        {...props}
        role="combobox"
        aria-expanded={open && items.length > 0}
        aria-controls={`${uid}-list`}
        aria-autocomplete="list"
        aria-invalid={invalid || undefined}
        aria-activedescendant={open && active >= 0 && items[active] ? `${uid}-${active}` : undefined}
        autoComplete="off"
        className={cn('pr-9', invalid && 'border-danger')}
        value={value}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 120)}
        onChange={(e) => {
          onChange(e.target.value);
          setOpen(true);
          setActive(-1);
        }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') {
            e.preventDefault();
            setOpen(true);
            setActive((i) => Math.min(i + 1, items.length - 1));
          } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            setActive((i) => Math.max(i - 1, 0));
          } else if (e.key === 'Enter' && open && active >= 0 && items[active]) {
            e.preventDefault(); // só escolhe a sugestão; sem seta, o Enter envia o formulário
            pick(items[active]);
          } else if (e.key === 'Escape' && open) {
            e.stopPropagation();
            setOpen(false);
          }
        }}
      />
      <ChevronDown aria-hidden className="pointer-events-none absolute top-1/2 right-3 h-4 w-4 -translate-y-1/2 text-muted" />
      {open && items.length > 0 && (
        <ul
          id={`${uid}-list`}
          role="listbox"
          aria-label="Sugestões"
          className="absolute z-20 mt-1 max-h-56 w-full overflow-auto rounded-lg border bg-card py-1 shadow-lg"
        >
          {items.map((s, i) => (
            <li
              key={s}
              id={`${uid}-${i}`}
              role="option"
              aria-selected={i === active}
              onMouseDown={(e) => e.preventDefault()}
              onClick={(e) => {
                e.preventDefault(); // o Field envolve tudo num <label>; evita repassar o clique
                pick(s);
              }}
              onMouseEnter={() => setActive(i)}
              className={cn('cursor-pointer px-3 py-2 text-sm', i === active && 'bg-teal-50')}
            >
              {s}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
