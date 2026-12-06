export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

function messageFrom(body: unknown, fallback: string): string {
  if (body && typeof body === 'object' && 'message' in body) {
    const m = (body as { message: unknown }).message;
    if (Array.isArray(m)) return m.join('. ');
    if (typeof m === 'string') return m;
  }
  return fallback;
}

/** Chamada à API via BFF (/api/*). Cookies httpOnly vão automaticamente. */
export async function api<T = unknown>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  const res = await fetch(`/api/${path.replace(/^\//, '')}`, {
    method: init.method ?? 'GET',
    headers: init.body !== undefined ? { 'content-type': 'application/json' } : undefined,
    body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
    credentials: 'same-origin',
  });

  if (res.status === 204) return undefined as T;

  const text = await res.text();
  let data: unknown = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = null;
  }

  if (!res.ok) {
    throw new ApiError(res.status, messageFrom(data, 'Não foi possível concluir a operação'));
  }
  return data as T;
}

// ---------------------------------------------------------------------------
// Tipos do domínio (espelham as respostas da API)
// ---------------------------------------------------------------------------

export interface Me {
  id: string;
  name: string;
  email: string;
  role: string;
  permissions: string[];
  clinic: { id: string; name: string; plan: string; type: string; logoUrl: string | null; stockAlertsEnabled: boolean } | null;
  preferences: { stockExpiryEmails: boolean };
}

export interface Patient {
  id: string;
  name: string;
  document: string | null;
  email: string | null;
  phone: string | null;
  birthDate: string | null;
  notes: string | null;
  active?: boolean;
  anonymizedAt?: string | null;
  updatedAt?: string;
  insuranceId?: string | null;
  insuranceCardNumber?: string | null;
  insurance?: { id: string; name: string } | null;
  /** Autorizou lembretes por SMS/WhatsApp no celular cadastrado. */
  messagingConsent?: boolean;
  messagingConsentAt?: string | null;
}

export interface Insurance {
  id: string;
  name: string;
  code: string | null;
  active: boolean;
}

export interface Paginated<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

export interface Professional {
  id: string;
  name: string;
  specialty: string;
  color: string | null;
  registryType?: string | null;
  registryCode?: string | null;
  email?: string | null;
  phone?: string | null;
}

export type AppointmentStatus =
  | 'SCHEDULED'
  | 'CONFIRMED'
  | 'CHECKED_IN'
  | 'IN_PROGRESS'
  | 'COMPLETED'
  | 'CANCELED'
  | 'NO_SHOW';

export interface Appointment {
  id: string;
  startsAt: string;
  endsAt: string;
  status: AppointmentStatus;
  reason: string | null;
  patient: { id: string; name: string; phone: string | null };
  professional: { id: string; name: string; specialty: string; color: string | null };
}

export interface RecordEntry {
  id: string;
  title: string | null;
  content: string;
  amendsId: string | null;
  createdAt: string;
  author: { id: string; name: string; role: string };
}

export type TxType = 'INCOME' | 'EXPENSE';
export type TxStatus = 'PENDING' | 'PAID' | 'CANCELED';

export interface Transaction {
  id: string;
  type: TxType;
  status: TxStatus;
  description: string;
  category: string;
  amountCents: number;
  dueDate: string;
  paidAt: string | null;
  paymentMethod: string | null;
  patient: { id: string; name: string } | null;
}

export interface FinanceSummary {
  month: string;
  receivedCents: number;
  toReceiveCents: number;
  paidCents: number;
  toPayCents: number;
  balanceCents: number;
  projectedCents: number;
  byCategory: { type: TxType; category: string; totalCents: number }[];
  daily: { date: string; incomeCents: number; expenseCents: number }[];
}

export const PAYMENT_LABEL: Record<string, string> = {
  CASH: 'Dinheiro',
  PIX: 'Pix',
  CREDIT_CARD: 'Cartão de crédito',
  DEBIT_CARD: 'Cartão de débito',
  BANK_TRANSFER: 'Transferência',
  HEALTH_PLAN: 'Convênio',
  OTHER: 'Outro',
};

export interface TeamUser {
  id: string;
  name: string;
  email: string;
  role: string;
  status: 'ACTIVE' | 'INACTIVE';
  extraPermissions: string[];
  lastLoginAt: string | null;
}

/** Permissões sensíveis que o proprietário pode autorizar caso a caso. */
export const EXTRA_PERMISSION_LABEL: Record<string, string> = {
  'medical_records:read': 'Ver prontuários',
  'medical_records:write': 'Editar prontuários',
  'finance:read': 'Ver financeiro',
  'reports:read': 'Ver relatórios',
  'privacy:manage': 'Exportar e anonimizar dados de pacientes (LGPD)',
  'audit:read': 'Consultar a trilha de auditoria',
  'insurances:read': 'Ver convênios',
  'insurances:manage': 'Gerenciar convênios',
};

export const ROLE_LABEL: Record<string, string> = {
  SUPER_ADMIN: 'Superadministrador',
  OWNER: 'Proprietário',
  ADMIN: 'Administrador',
  MANAGER: 'Gerente',
  RECEPTIONIST: 'Recepcionista',
  PROFESSIONAL: 'Profissional',
  FINANCE: 'Financeiro',
};

export const STATUS_LABEL: Record<AppointmentStatus, string> = {
  SCHEDULED: 'Agendado',
  CONFIRMED: 'Confirmado',
  CHECKED_IN: 'Chegou',
  IN_PROGRESS: 'Em atendimento',
  COMPLETED: 'Concluído',
  CANCELED: 'Cancelado',
  NO_SHOW: 'Faltou',
};

export interface AuditItem {
  id: string;
  action: string;
  createdAt: string;
  ipAddress: string | null;
  userId: string | null;
  userName: string | null;
  entity: string | null;
  entityId: string | null;
  patientName: string | null;
  metadata: Record<string, unknown> | null;
}

export const AUDIT_ACTION_LABEL: Record<string, string> = {
  'medical_record.read': 'Leu o prontuário',
  'medical_record.write': 'Registrou no prontuário',
  'privacy.export': 'Exportou dados do titular',
  'privacy.anonymize': 'Anonimizou o paciente',
  'auth.login': 'Entrou no sistema',
  'auth.login_failed': 'Tentativa de login com senha errada',
  'auth.login_blocked': 'Tentativa de login em conta bloqueada',
  'auth.account_locked': 'Conta bloqueada por excesso de tentativas',
  'auth.password_reset': 'Redefiniu a senha',
  'user.invited': 'Convidou um usuário',
  'user.updated': 'Alterou um usuário',
  'user.invite_resent': 'Reenviou um convite',
  'clinic.registered': 'Cadastrou a clínica',
  'platform.clinic_updated': 'Plano ou situação da clínica alterados pela plataforma',
  'medical_record.attachment_upload': 'Anexou um arquivo ao prontuário',
  'medical_record.attachment_list': 'Listou os anexos do prontuário',
  'medical_record.attachment_read': 'Baixou um anexo do prontuário',
  'billing.claim_created': 'Criou uma guia de convênio',
  'billing.claim_updated': 'Editou uma guia de convênio',
  'billing.claim_submitted': 'Enviou uma guia ao convênio',
  'billing.claim_paid': 'Registrou pagamento de guia',
  'billing.claim_denied': 'Registrou negativa de guia',
  'billing.claim_canceled': 'Cancelou uma guia',
  'billing.batch_created': 'Enviou um lote de guias',
  'billing.batch_protocol_set': 'Registrou o protocolo de um lote',
  'billing.claims_exported': 'Exportou guias em planilha',
  'patient.messaging_consent_changed': 'Alterou o consentimento de lembretes por SMS/WhatsApp',
  'clinic.settings_changed': 'Alterou as configurações da clínica',
  'appointment.confirmed_by_patient': 'Paciente confirmou pelo link',
  'appointment.canceled_by_patient': 'Paciente cancelou pelo link',
  'finance.created': 'Criou um lançamento financeiro',
  'finance.updated': 'Alterou um lançamento financeiro',
};

export interface OverviewReport {
  from: string;
  to: string;
  total: number;
  newPatients: number;
  byStatus: Record<string, number>;
  byDay: { date: string; count: number }[];
  byProfessional: { professionalId: string; name: string; count: number }[];
  noShowRate: number | null;
  cancelRate: number | null;
}

// ---------------------------------------------------------------------------
// Plano e limites
// ---------------------------------------------------------------------------
export type PlanTier = 'TRIAL' | 'STARTER' | 'PRO' | 'ENTERPRISE';
export type PlanResource = 'users' | 'professionals' | 'patients' | 'storageBytes';

export interface PlanOverview {
  plan: PlanTier;
  trialEndsAt: string | null;
  trialExpired: boolean;
  usage: Record<PlanResource, { used: number; limit: number | null }>;
}

export const PLAN_LABEL: Record<PlanTier, string> = {
  TRIAL: 'Período de teste',
  STARTER: 'Starter',
  PRO: 'Pro',
  ENTERPRISE: 'Enterprise',
};

export const PLAN_RESOURCE_LABEL: Record<PlanResource, string> = {
  users: 'Usuários',
  professionals: 'Profissionais',
  patients: 'Pacientes ativos',
  storageBytes: 'Armazenamento de anexos',
};

export function fmtBytes(n: number): string {
  if (n >= 1024 ** 3) return `${(n / 1024 ** 3).toFixed(1)} GB`;
  if (n >= 1024 ** 2) return `${(n / 1024 ** 2).toFixed(1)} MB`;
  if (n >= 1024) return `${Math.round(n / 1024)} KB`;
  return `${n} B`;
}

/** Dias inteiros que faltam até `iso` (mínimo 0). */
export function daysLeft(iso: string, now: number = Date.now()): number {
  return Math.max(0, Math.ceil((new Date(iso).getTime() - now) / 86_400_000));
}

// ---------------------------------------------------------------------------
// Estoque
// ---------------------------------------------------------------------------
export type StockMovementType = 'IN' | 'OUT' | 'ADJUST';

export interface StockItem {
  id: string;
  name: string;
  sku: string | null;
  unit: string;
  quantity: number;
  minQuantity: number;
  active: boolean;
  low: boolean;
}

export interface StockMovement {
  id: string;
  type: StockMovementType;
  delta: number;
  balanceAfter: number;
  reason: string | null;
  userName: string | null;
  createdAt: string;
}

export const STOCK_TYPE_LABEL: Record<StockMovementType, string> = { IN: 'Entrada', OUT: 'Saída', ADJUST: 'Ajuste de inventário' };

export interface StockBatch {
  id: string;
  lotCode: string;
  quantity: number;
  expiresAt: string | null;
  expired: boolean;
  daysLeft: number | null;
}

export interface ExpiringBatch extends StockBatch {
  itemId: string;
  itemName: string;
  unit: string;
}

/** yyyy-mm-dd → dd/mm/aaaa, sem passar por Date (evita deslocar o dia pelo fuso). */
export function fmtISODate(iso: string): string {
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y}`;
}

export type ClaimStatus = 'DRAFT' | 'SUBMITTED' | 'PAID' | 'DENIED' | 'CANCELED';

export interface Claim {
  id: string;
  competence: string;
  serviceDate: string;
  description: string;
  procedureCode: string | null;
  authorizationNumber: string | null;
  amountCents: number;
  paidAmountCents: number | null;
  glosaCents: number;
  status: ClaimStatus;
  denialReason: string | null;
  insurance: { id: string; name: string };
  patient: { id: string; name: string };
}

export interface ClaimSummary {
  competence: string;
  total: { claims: number; billedCents: number; paidCents: number; glosaCents: number; openCents: number };
  items: { insuranceId: string; insuranceName: string; claims: number; billedCents: number; paidCents: number; glosaCents: number; openCents: number }[];
}

export interface ClaimBatch {
  id: string;
  competence: string;
  protocol: string | null;
  claimsCount: number;
  totalCents: number;
  createdAt: string;
  insurance: { id: string; name: string };
}
