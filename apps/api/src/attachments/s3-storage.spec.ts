import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand } from '@aws-sdk/client-s3';
import { createFileStorage, LocalDiskStorage, S3Storage } from './storage';

const KEY = '11111111-1111-4111-8111-111111111111/22222222-2222-4222-8222-222222222222';

function fake() {
  const sent: unknown[] = [];
  const client = {
    send: jest.fn(async (cmd: unknown) => {
      sent.push(cmd);
      if (cmd instanceof GetObjectCommand) return { Body: { transformToByteArray: async () => new TextEncoder().encode('conteúdo') } };
      return {};
    }),
  };
  return { client, sent };
}

describe('S3Storage', () => {
  it('put: sem sobrescrever, criptografado e com o prefixo', async () => {
    const { client, sent } = fake();
    await new S3Storage('bkt', client, 'prod/').put(KEY, Buffer.from('abc'));
    const cmd = sent[0] as PutObjectCommand;
    expect(cmd).toBeInstanceOf(PutObjectCommand);
    expect(cmd.input).toMatchObject({ Bucket: 'bkt', Key: `prod/${KEY}`, IfNoneMatch: '*', ServerSideEncryption: 'AES256', ContentLength: 3 });
  });

  it('get devolve os bytes', async () => {
    const { client } = fake();
    expect((await new S3Storage('bkt', client).get(KEY)).toString()).toBe('conteúdo');
  });

  it('remove não propaga falha (só registra)', async () => {
    const client = { send: jest.fn().mockRejectedValue(new Error('rede')) };
    await expect(new S3Storage('bkt', client).remove(KEY)).resolves.toBeUndefined();
    expect(client.send.mock.calls[0][0]).toBeInstanceOf(DeleteObjectCommand);
  });

  it('put que falha propaga o erro (o upload é desfeito pelo serviço)', async () => {
    const client = { send: jest.fn().mockRejectedValue(new Error('PreconditionFailed')) };
    await expect(new S3Storage('bkt', client).put(KEY, Buffer.from('x'))).rejects.toThrow('PreconditionFailed');
  });

  it('chaves fora do padrão são recusadas sem chamar a rede', async () => {
    const { client } = fake();
    const s = new S3Storage('bkt', client);
    for (const bad of ['../x', `${KEY}/extra`, '/etc/passwd', '', 'abc']) {
      await expect(s.put(bad, Buffer.from('x'))).rejects.toThrow();
      await expect(s.get(bad)).rejects.toThrow();
    }
    expect(client.send).not.toHaveBeenCalled();
  });
});

describe('createFileStorage', () => {
  it('sem S3_BUCKET usa o disco; com S3_BUCKET usa S3', () => {
    expect(createFileStorage({})).toBeInstanceOf(LocalDiskStorage);
    expect(createFileStorage({ S3_BUCKET: 'b', S3_REGION: 'sa-east-1' })).toBeInstanceOf(S3Storage);
  });
});
