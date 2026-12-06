import { assertProductionSecret } from './env';

describe('segredos em produção', () => {
  it('aceita um segredo longo e aleatório', () => {
    expect(() => assertProductionSecret('X', 'k3Jd9sLq0vWm2Zp8Rt5yUc1Hn7BfAe4GxQi6TaYo3Vw=')).not.toThrow();
  });
  it('recusa segredo curto', () => {
    expect(() => assertProductionSecret('X', 'curto')).toThrow(/32 caracteres/);
  });
  it('recusa o valor de exemplo do .env.example, mesmo com mais de 32 caracteres', () => {
    expect(() => assertProductionSecret('X', 'troque-este-segredo-de-acesso-por-um-valor-longo')).toThrow(/valor de exemplo/);
    expect(() => assertProductionSecret('X', 'changeme-changeme-changeme-changeme-1234')).toThrow(/valor de exemplo/);
  });
  it('o segredo do próprio .env.example é recusado (nunca cai em produção por engano)', () => {
    const fs = require('node:fs') as typeof import('node:fs');
    const line = fs.readFileSync(require('node:path').join(__dirname, '../../../../.env.example'), 'utf8').split('\n').find((l) => l.startsWith('JWT_ACCESS_SECRET='))!;
    expect(() => assertProductionSecret('X', line.split('=')[1])).toThrow();
  });
});
