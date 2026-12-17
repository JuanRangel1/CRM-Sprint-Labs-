import { AsyncLocalStorage } from 'node:async_hooks';

/** Contexto da requisição: a clínica vem do banco (JwtAuthGuard), nunca do cliente. */
/** Objeto mutável: o middleware cria; o JwtAuthGuard preenche depois de autenticar. */
export interface TenantStore {
  clinicId?: string;
}

export const tenantContext = new AsyncLocalStorage<TenantStore>();

/** Abre um store por requisição. Registrar com app.use() ANTES dos guards. */
export function tenantContextMiddleware(_req: unknown, _res: unknown, next: () => void) {
  tenantContext.run({}, next);
}
