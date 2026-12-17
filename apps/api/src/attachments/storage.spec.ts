import { mkdtemp, readdir, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { LocalDiskStorage } from './storage';

const CLINIC = '11111111-1111-4111-8111-111111111111';
const FILE = '22222222-2222-4222-8222-222222222222';

describe('LocalDiskStorage', () => {
  let dir: string;
  let storage: LocalDiskStorage;
  beforeEach(async () => {
    dir = await mkdtemp(path.join(os.tmpdir(), 'crm-storage-'));
    storage = new LocalDiskStorage(dir);
  });
  afterEach(() => rm(dir, { recursive: true, force: true }));

  it('grava, lê e remove', async () => {
    const key = `${CLINIC}/${FILE}`;
    await storage.put(key, Buffer.from('conteúdo'));
    expect((await storage.get(key)).toString()).toBe('conteúdo');
    await storage.remove(key);
    await expect(storage.get(key)).rejects.toThrow();
    await storage.remove(key); // remover de novo não falha
  });

  it('nunca sobrescreve um arquivo existente', async () => {
    const key = `${CLINIC}/${FILE}`;
    await storage.put(key, Buffer.from('original'));
    await expect(storage.put(key, Buffer.from('outro'))).rejects.toThrow();
    expect((await storage.get(key)).toString()).toBe('original');
  });

  it('chaves fora do padrão (path traversal) são recusadas e nada é criado', async () => {
    for (const bad of ['../fora', `${CLINIC}/../../fora`, '/etc/passwd', `${CLINIC}/${FILE}/extra`, `${CLINIC}\\${FILE}`, '', 'abc']) {
      await expect(storage.put(bad, Buffer.from('x'))).rejects.toThrow();
      await expect(storage.get(bad)).rejects.toThrow();
    }
    expect(await readdir(dir)).toEqual([]);
  });
});
