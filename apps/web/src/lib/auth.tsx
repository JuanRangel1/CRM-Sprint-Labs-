'use client';

import { useQuery } from '@tanstack/react-query';
import { ApiError, api, Me } from './api';

export const ME_KEY = ['me'] as const;

export function useMe() {
  return useQuery<Me, ApiError>({
    queryKey: ME_KEY,
    queryFn: () => api<Me>('auth/me'),
    staleTime: 60_000,
    retry: false,
  });
}

/** Permissões vêm do servidor; a UI só as usa para esconder o que não cabe ao usuário. A API é quem impõe. */
export function useCan() {
  const { data } = useMe();
  const set = new Set(data?.permissions ?? []);
  return (permission: string) => set.has(permission);
}
