function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Variável de ambiente obrigatória ausente: ${name}`);
  return value;
}

function int(name: string, fallback: number): number {
  const raw = process.env[name];
  const parsed = raw ? parseInt(raw, 10) : fallback;
  return Number.isFinite(parsed) ? parsed : fallback;
}

/** Em produção o segredo precisa ser longo e não pode ser o valor de exemplo do .env.example (público). */
export function assertProductionSecret(name: string, secret: string): void {
  if (secret.length < 32) throw new Error(`${name} deve ter ao menos 32 caracteres em produção`);
  if (/troque|changeme|change-me|example|exemplo|secret123/i.test(secret)) throw new Error(`${name} ainda está com o valor de exemplo: gere um segredo próprio (openssl rand -base64 48)`);
}

export const env = {
  get nodeEnv() {
    return process.env.NODE_ENV ?? 'development';
  },
  get isProduction() {
    return this.nodeEnv === 'production';
  },
  get isTest() {
    return this.nodeEnv === 'test';
  },
  get port() {
    return int('PORT', 3001);
  },
  get corsOrigin() {
    return (process.env.CORS_ORIGIN ?? 'http://localhost:3000').split(',');
  },
  /** Sem REDIS_URL (dev simples) os e-mails só são registrados em log. */
  get redisUrl(): string | undefined {
    return process.env.REDIS_URL || undefined;
  },
  get webUrl() {
    return process.env.WEB_URL ?? 'http://localhost:3000';
  },
  get jwtAccessSecret() {
    const secret = required('JWT_ACCESS_SECRET');
    if (this.isProduction) assertProductionSecret('JWT_ACCESS_SECRET', secret);
    return secret;
  },
  get jwtAccessTtl() {
    return process.env.JWT_ACCESS_TTL ?? '15m';
  },
  get refreshTtlDays() {
    return int('REFRESH_TTL_DAYS', 30);
  },
  get maxFailedLogins() {
    return int('MAX_FAILED_LOGINS', 5);
  },
  get lockoutMinutes() {
    return int('LOCKOUT_MINUTES', 15);
  },
  get passwordResetTtlMinutes() {
    return int('PASSWORD_RESET_TTL_MINUTES', 30);
  },
};
