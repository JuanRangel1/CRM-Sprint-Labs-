'use client';

import { useQuery } from '@tanstack/react-query';
import { Search } from 'lucide-react';
import { useEffect, useId, useState } from 'react';
import { Input } from '@/components/ui/form';
import { api, Paginated, Patient } from '@/lib/api';
import { cn } from '@/lib/utils';

/** Busca de paciente por nome (combobox ARIA). Substitui o select limitado a 100 registros. */
export function PatientPicker({
  value,
  onChange,
  invalid,
}: {
  value: Patient | null;
  onChange: (p: Patient | null) => void;
  invalid?: boolean;
}) {
  const uid = useId();
  const [text, setText] = useState('');
  const [term, setTerm] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);

  useEffect(() => {
    const t = setTimeout(() => setTerm(text.trim()), 250);
    return () => clearTimeout(t);
  }, [text]);

  const results = useQuery({
    queryKey: ['patients', 'picker', term],
    queryFn: () => api<Paginated<Patient>>(`patients?pageSize=8${term ? `&search=${encodeURIComponent(term)}` : ''}`),
    enabled: open && !value,
  });
  const items = results.data?.items ?? [];

  function pick(p: Patient) {
    onChange(p);
    setOpen(false);
    setText('');
  }

  if (value) {
    return (
      <div className="flex h-10 items-center justify-between gap-2 rounded-lg border bg-slate-50 px-3 text-sm">
        <span className="truncate font-medium">{value.name}</span>
        <button
          type="button"
          onClick={() => onChange(null)}
          className="cursor-pointer text-xs font-semibold text-primary hover:underline"
        >
          Trocar
        </button>
      </div>
    );
  }

  return (
    <div className="relative">
      <Search aria-hidden className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
      <Input
        data-autofocus
        role="combobox"
        aria-expanded={open}
        aria-controls={`${uid}-list`}
        aria-autocomplete="list"
        aria-invalid={invalid || undefined}
        aria-activedescendant={open && items[active] ? `${uid}-${items[active].id}` : undefined}
        autoComplete="off"
        placeholder="Buscar paciente pelo nome"
        className={cn('pl-9', invalid && 'border-danger')}
        value={text}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 120)}
        onChange={(e) => {
          setText(e.target.value);
          setOpen(true);
          setActive(0);
        }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') {
            e.preventDefault();
            setOpen(true);
            setActive((i) => Math.min(i + 1, items.length - 1));
          } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            setActive((i) => Math.max(i - 1, 0));
          } else if (e.key === 'Enter' && open && items[active]) {
            e.preventDefault();
            pick(items[active]);
          } else if (e.key === 'Escape' && open) {
            e.stopPropagation();
            setOpen(false);
          }
        }}
      />
      {open && (
        <ul
          id={`${uid}-list`}
          role="listbox"
          aria-label="Pacientes"
          className="absolute z-10 mt-1 max-h-60 w-full overflow-auto rounded-lg border bg-card py-1 shadow-lg"
        >
          {results.isPending && <li className="px-3 py-2 text-sm text-muted">Buscando…</li>}
          {results.isError && <li className="px-3 py-2 text-sm text-danger">Não foi possível buscar.</li>}
          {results.isSuccess && items.length === 0 && <li className="px-3 py-2 text-sm text-muted">Nenhum paciente encontrado.</li>}
          {items.map((p, i) => (
            <li
              key={p.id}
              id={`${uid}-${p.id}`}
              role="option"
              aria-selected={i === active}
              onMouseDown={(e) => e.preventDefault()}
              onClick={(e) => {
                // O Field envolve tudo num <label>: sem isto o clique é repassado ao primeiro controle
                // do rótulo, que após a escolha é o botão "Trocar", e desfaria a seleção.
                e.preventDefault();
                pick(p);
              }}
              onMouseEnter={() => setActive(i)}
              className={cn('cursor-pointer px-3 py-2 text-sm', i === active && 'bg-teal-50')}
            >
              <span className="block font-medium">{p.name}</span>
              {p.phone && <span className="tnum block text-xs text-muted">{p.phone}</span>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
