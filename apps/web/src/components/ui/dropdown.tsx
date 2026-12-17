'use client';

import { Check, ChevronDown } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { cn } from '@/lib/utils';

export interface DropdownOption {
  value: string;
  label: string;
}

interface DropdownProps {
  value: string;
  onChange: (value: string) => void;
  options: readonly DropdownOption[];
  name?: string;
  invalid?: boolean;
  className?: string;
}

/**
 * Lista de escolha personalizada, sem dependências. Segue o padrão ARIA "select-only combobox":
 * o foco fica no botão, as opções são anunciadas por aria-activedescendant e funcionam
 * as setas, Home/End, Enter/Espaço, Esc e digitar a primeira letra.
 */
export function Dropdown({ value, onChange, options, name, invalid, className }: DropdownProps) {
  const uid = useId();
  const listId = `${uid}-list`;
  const rootRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const selectedIndex = Math.max(
    0,
    options.findIndex((o) => o.value === value),
  );
  const [active, setActive] = useState(selectedIndex);
  const selected = options[selectedIndex];

  // Fecha ao clicar fora
  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [open]);

  // Mantém a opção ativa visível ao navegar com o teclado
  useEffect(() => {
    if (!open) return;
    document.getElementById(`${uid}-opt-${active}`)?.scrollIntoView({ block: 'nearest' });
  }, [open, active, uid]);

  function openList() {
    setActive(selectedIndex);
    setOpen(true);
  }

  function choose(index: number) {
    onChange(options[index].value);
    setOpen(false);
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLButtonElement>) {
    const last = options.length - 1;
    switch (e.key) {
      case 'ArrowDown':
        e.preventDefault();
        if (!open) openList();
        else setActive((i) => Math.min(i + 1, last));
        break;
      case 'ArrowUp':
        e.preventDefault();
        if (!open) openList();
        else setActive((i) => Math.max(i - 1, 0));
        break;
      case 'Home':
        if (open) {
          e.preventDefault();
          setActive(0);
        }
        break;
      case 'End':
        if (open) {
          e.preventDefault();
          setActive(last);
        }
        break;
      case 'Enter':
      case ' ':
        e.preventDefault();
        if (!open) openList();
        else choose(active);
        break;
      case 'Escape':
        if (open) {
          e.preventDefault();
          setOpen(false);
        }
        break;
      case 'Tab':
        setOpen(false);
        break;
      default:
        // Digitar uma letra salta para a próxima opção que começa com ela
        if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
          const ch = e.key.toLocaleLowerCase('pt-BR');
          const start = open ? active + 1 : selectedIndex + 1;
          const order = [...options.keys()].map((_, n) => (start + n) % options.length);
          const hit = order.find((i) => options[i].label.toLocaleLowerCase('pt-BR').startsWith(ch));
          if (hit !== undefined) {
            if (open) setActive(hit);
            else onChange(options[hit].value);
          }
        }
    }
  }

  return (
    <div ref={rootRef} className={cn('relative', className)}>
      {name ? <input type="hidden" name={name} value={value} /> : null}
      <button
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        aria-invalid={invalid || undefined}
        aria-activedescendant={open ? `${uid}-opt-${active}` : undefined}
        onClick={() => (open ? setOpen(false) : openList())}
        onKeyDown={onKeyDown}
        className={cn(
          'flex h-12 w-full cursor-pointer items-center justify-between gap-3 rounded-xl border bg-card px-3.5 text-left text-base transition-colors',
          'hover:border-slate-300 focus-visible:border-primary',
          open && 'border-primary ring-4 ring-primary/10',
          invalid && 'border-danger',
        )}
      >
        <span className="truncate">{selected?.label}</span>
        <ChevronDown
          aria-hidden
          className={cn('h-4 w-4 shrink-0 text-muted transition-transform duration-200', open && 'rotate-180')}
        />
      </button>

      {open ? (
        <ul
          id={listId}
          role="listbox"
          tabIndex={-1}
          className="absolute left-0 right-0 top-full z-20 mt-1.5 max-h-80 overflow-auto rounded-xl border bg-card p-1 shadow-lg shadow-slate-900/10 motion-safe:animate-[dropdown-in_0.14s_ease-out]"
        >
          {options.map((o, i) => (
            <li
              key={o.value}
              id={`${uid}-opt-${i}`}
              role="option"
              aria-selected={i === selectedIndex}
              onMouseEnter={() => setActive(i)}
              // preventDefault: a lista fica dentro de um <label>, que reenviaria o clique ao botão e reabriria a lista
              onClick={(e) => {
                e.preventDefault();
                choose(i);
              }}
              className={cn(
                'flex cursor-pointer items-center justify-between gap-3 rounded-lg px-3 py-2.5 text-sm',
                i === active && 'bg-teal-50',
                i === selectedIndex ? 'font-semibold text-primary' : 'text-foreground',
              )}
            >
              <span className="truncate">{o.label}</span>
              {i === selectedIndex ? <Check aria-hidden className="h-4 w-4 shrink-0" /> : null}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
