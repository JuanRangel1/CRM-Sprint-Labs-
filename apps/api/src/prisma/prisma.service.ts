import { Injectable, OnModuleDestroy } from '@nestjs/common';
import { parseDatabaseUrl } from '@crmclinicas/types';
import { PrismaPg } from '@prisma/adapter-pg';
import { Prisma, PrismaClient } from '@prisma/client';
import { tenantContext } from './tenant-context';

export function createPrismaClient(url: string | undefined = process.env.DATABASE_URL): PrismaClient {
  const { connectionString, schema } = parseDatabaseUrl(url);
  return new PrismaClient({ adapter: new PrismaPg({ connectionString }, { schema }) });
}

/** Modelos protegidos por Row-Level Security (ver prisma/rls/rls.sql). */
export const TENANT_MODELS = new Set(['Patient', 'Professional', 'Appointment', 'MedicalRecordEntry', 'FinancialTransaction', 'Insurance', 'RecordAttachment', 'StockItem', 'StockMovement', 'StockBatch', 'InsuranceClaim', 'ClaimBatch']);

export type Tx = Prisma.TransactionClient;
const lowerFirst = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);

/**
 * Tipo de injeção. A instância real é montada por `buildPrisma` (provider em PrismaModule):
 * um cliente estendido que, para os modelos de clínica, executa cada operação numa transação
 * com `set_config('app.clinic_id', ..., true)`. Assim a RLS do Postgres é uma segunda barreira
 * além dos filtros `clinicId` do código.
 */
export class PrismaService extends PrismaClient {
  /**
   * Transação interativa já com o contexto da clínica definido. Use quando precisar de
   * atomicidade entre várias operações (dentro dela, o `tx` NÃO passa pela extensão).
   */
  tenantTx!: <T>(clinicId: string, fn: (tx: Tx) => Promise<T>) => Promise<T>;
}

export function buildPrisma(base: PrismaClient = createPrismaClient()): PrismaService {
  const tenantTx = <T>(clinicId: string, fn: (tx: Tx) => Promise<T>): Promise<T> =>
    base.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT set_config('app.clinic_id', ${clinicId}, true)`;
      return fn(tx);
    });

  const extended = base
    .$extends({
      query: {
        $allModels: {
          async $allOperations({ model, operation, args, query }) {
            const ctx = tenantContext.getStore();
            const clinicId = ctx?.clinicId;
            if (!clinicId || !TENANT_MODELS.has(model)) return query(args);
            return tenantTx(clinicId, (tx) => (tx as any)[lowerFirst(model)][operation](args));
          },
        },
      },
    })
    .$extends({ client: { tenantTx } });

  return extended as unknown as PrismaService;
}

/** Fecha o cliente base quando a aplicação encerra. */
@Injectable()
export class PrismaLifecycle implements OnModuleDestroy {
  constructor(private readonly prisma: PrismaService) {}
  async onModuleDestroy() {
    await this.prisma.$disconnect();
  }
}
