import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { Injectable, Logger } from '@nestjs/common';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';

export const FILE_STORAGE = Symbol('FILE_STORAGE');

/** Contrato de armazenamento. Drivers: disco local e S3 (ou compatível: MinIO, R2, Spaces). */
export interface FileStorage {
  put(key: string, data: Buffer): Promise<void>;
  get(key: string): Promise<Buffer>;
  remove(key: string): Promise<void>;
}

const KEY_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/**
 * Disco local. A chave é `<clinicId>/<uuid>`, SEMPRE gerada pelo servidor; mesmo assim
 * é validada e o caminho final precisa ficar dentro da raiz (defesa contra path traversal).
 * Em produção, a raiz deve ser um volume persistente e com backup.
 */
@Injectable()
export class LocalDiskStorage implements FileStorage {
  private readonly logger = new Logger(LocalDiskStorage.name);
  private readonly root: string;

  constructor(root = process.env.STORAGE_DIR ?? './storage') {
    this.root = path.resolve(root);
  }

  private resolve(key: string): string {
    if (!KEY_RE.test(key)) throw new Error('Chave de armazenamento inválida');
    const full = path.resolve(this.root, key);
    if (!full.startsWith(this.root + path.sep)) throw new Error('Chave fora da raiz de armazenamento');
    return full;
  }

  async put(key: string, data: Buffer) {
    const full = this.resolve(key);
    await mkdir(path.dirname(full), { recursive: true, mode: 0o700 });
    await writeFile(full, data, { flag: 'wx', mode: 0o600 }); // 'wx': nunca sobrescreve
  }

  async get(key: string) {
    return readFile(this.resolve(key));
  }

  async remove(key: string) {
    try {
      await rm(this.resolve(key), { force: true });
    } catch (e) {
      this.logger.warn(`Falha ao remover arquivo órfão: ${(e as Error).message}`);
    }
  }
}

/** Subconjunto do S3Client usado aqui (facilita testar com um cliente falso). */
export interface S3Like {
  send(command: unknown): Promise<any>;
}

/**
 * S3 (ou compatível). Mesmas garantias do disco: chave `<clinicId>/<uuid>` validada, nunca
 * sobrescreve (`If-None-Match: *`) e criptografia em repouso (SSE-S3). O bucket deve ser PRIVADO
 * e sem acesso público; o download passa sempre pela API (autorização + auditoria), nunca por URL do bucket.
 */
export class S3Storage implements FileStorage {
  private readonly logger = new Logger(S3Storage.name);

  constructor(
    private readonly bucket: string,
    private readonly client: S3Like,
    private readonly prefix = '',
  ) {}

  private key(key: string): string {
    if (!KEY_RE.test(key)) throw new Error('Chave de armazenamento inválida');
    return `${this.prefix}${key}`;
  }

  async put(key: string, data: Buffer) {
    await this.client.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: this.key(key),
        Body: data,
        ContentLength: data.length,
        ContentType: 'application/octet-stream', // o tipo real vem do banco, validado no upload
        IfNoneMatch: '*',
        ServerSideEncryption: 'AES256',
      }),
    );
  }

  async get(key: string) {
    const res = await this.client.send(new GetObjectCommand({ Bucket: this.bucket, Key: this.key(key) }));
    if (!res.Body) throw new Error('Arquivo sem conteúdo');
    return Buffer.from(await res.Body.transformToByteArray());
  }

  async remove(key: string) {
    try {
      await this.client.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: this.key(key) }));
    } catch (e) {
      this.logger.warn(`Falha ao remover arquivo órfão: ${(e as Error).message}`);
    }
  }
}

/**
 * Escolhe o driver pelo ambiente: com `S3_BUCKET` usa S3; sem, disco local.
 * Credenciais pela cadeia padrão da AWS (AWS_ACCESS_KEY_ID/AWS_SECRET_ACCESS_KEY ou papel da instância).
 * Para compatíveis: `S3_ENDPOINT` e, se precisar, `S3_FORCE_PATH_STYLE=true`.
 */
export function createFileStorage(env: NodeJS.ProcessEnv = process.env): FileStorage {
  const bucket = env.S3_BUCKET;
  if (!bucket) return new LocalDiskStorage(env.STORAGE_DIR ?? './storage');
  const client = new S3Client({
    region: env.S3_REGION ?? 'us-east-1',
    endpoint: env.S3_ENDPOINT || undefined,
    forcePathStyle: env.S3_FORCE_PATH_STYLE === 'true',
  });
  return new S3Storage(bucket, client, env.S3_PREFIX ?? '');
}
