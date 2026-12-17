'use client';

import { useQuery } from '@tanstack/react-query';
import { forwardRef } from 'react';
import { Field, Input, Select } from '@/components/ui/form';
import { api, Insurance } from '@/lib/api';
import { useCan } from '@/lib/auth';

/** Lista os convênios ativos; mantém o atual do paciente mesmo se foi desativado depois. */
export const InsuranceSelect = forwardRef<HTMLSelectElement, React.SelectHTMLAttributes<HTMLSelectElement> & { current?: { id: string; name: string } | null }>(
  function InsuranceSelect({ current, ...props }, ref) {
    const list = useQuery({ queryKey: ['insurances', 'active'], queryFn: () => api<Insurance[]>('insurances') });
    const options = list.data ?? [];
    const extra = current && !options.some((o) => o.id === current.id) ? current : null;
    return (
      <Select ref={ref} {...props}>
        <option value="">Particular (sem convênio)</option>
        {extra && <option value={extra.id}>{extra.name} (inativo)</option>}
        {options.map((o) => (
          <option key={o.id} value={o.id}>
            {o.name}
          </option>
        ))}
      </Select>
    );
  },
);

/** Par de campos do formulário de paciente; some para quem não pode ver convênios. */
export function InsuranceFields({
  register,
  current,
}: {
  register: (name: 'insuranceId' | 'insuranceCardNumber') => object;
  current?: { id: string; name: string } | null;
}) {
  const can = useCan();
  if (!can('insurances:read')) return null;
  return (
    <>
      <Field label="Convênio">
        <InsuranceSelect current={current} {...register('insuranceId')} />
      </Field>
      <Field label="Carteirinha">
        <Input {...register('insuranceCardNumber')} />
      </Field>
    </>
  );
}
