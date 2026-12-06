import { BadRequestException, Inject, Injectable, InternalServerErrorException, Logger, NotFoundException, PayloadTooLargeException, ServiceUnavailableException, UnprocessableEntityException, UnsupportedMediaTypeException } from '@nestjs/common';
import { createHash, randomUUID } from 'node:crypto';
import { TenantUser } from '../common/auth-user';
import { PlansService } from '../plans/plans.service';
import { PrismaService } from '../prisma/prisma.service';
import { UploadAttachmentDto } from './attachments.dto';
import { detectFileType, safeFileName } from './file-type';
import { FILE_STORAGE, FileStorage } from './storage';
import { VIRUS_SCANNER, VirusScanner } from './virus-scanner';

export const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024;

export interface UploadedFile {
  originalname: string;
  size: number;
  buffer: Buffer;
}

const SELECT = { id: true, fileName: true, mimeType: true, sizeBytes: true, description: true, recordEntryId: true, createdAt: true } as const;

/**
 * Anexos do prontuário: mesmas regras do prontuário. Exigem medical_records:read/write,
 * são imutáveis (sem editar/apagar) e todo acesso vai para a auditoria.
 */
@Injectable()
export class AttachmentsService {
  private readonly logger = new Logger(AttachmentsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly plans: PlansService,
    @Inject(FILE_STORAGE) private readonly storage: FileStorage,
    @Inject(VIRUS_SCANNER) private readonly scanner: VirusScanner,
  ) {}

  /** Antivírus (clamd) antes de gravar. Falha fechado: se o antivírus está configurado e não responde, o envio é recusado. */
  private async scan(user: TenantUser, patientId: string, buffer: Buffer, ip?: string) {
    let result;
    try {
      result = await this.scanner.scan(buffer);
    } catch (e) {
      this.logger.error(`antivírus indisponível: ${(e as Error).message}`);
      if (process.env.CLAMD_FAIL_OPEN === 'true') return; // escolha explícita do operador
      throw new ServiceUnavailableException('Não foi possível verificar o arquivo agora. Tente novamente em instantes.');
    }
    if (result.clean) return;
    await this.prisma.auditLog.create({
      data: {
        clinicId: user.clinicId,
        userId: user.id,
        action: 'medical_record.attachment_rejected_malware',
        entity: 'Patient',
        entityId: patientId,
        ipAddress: ip,
        metadata: { signature: result.signature, sha256: createHash('sha256').update(buffer).digest('hex'), sizeBytes: buffer.length }, // nunca o nome do arquivo
      },
    });
    throw new UnprocessableEntityException('O arquivo foi recusado pelo antivírus.');
  }

  async upload(user: TenantUser, patientId: string, file: UploadedFile | undefined, dto: UploadAttachmentDto, ip?: string) {
    if (!file || !file.buffer?.length) throw new BadRequestException('Envie um arquivo no campo "file"');
    if (file.size > MAX_ATTACHMENT_BYTES) throw new PayloadTooLargeException('Arquivo maior que 10 MB');
    await this.assertPatient(user, patientId);

    const type = detectFileType(file.buffer);
    if (!type) throw new UnsupportedMediaTypeException('Formato não aceito. Envie PDF, PNG, JPEG ou WebP.');

    const fileName = safeFileName(file.originalname, type.ext);
    await this.scan(user, patientId, file.buffer, ip);
    const storageKey = `${user.clinicId}/${randomUUID()}`;
    const sha256 = createHash('sha256').update(file.buffer).digest('hex');

    await this.storage.put(storageKey, file.buffer);
    try {
      return await this.plans.withinLimit(user.clinicId, 'storageBytes', file.buffer.length, async (tx) => {
        if (dto.recordEntryId) {
          const entry = await tx.medicalRecordEntry.findFirst({ where: { id: dto.recordEntryId, clinicId: user.clinicId, patientId }, select: { id: true } });
          if (!entry) throw new NotFoundException('Registro do prontuário não encontrado');
        }
        const row = await tx.recordAttachment.create({
          data: {
            clinicId: user.clinicId,
            patientId,
            recordEntryId: dto.recordEntryId,
            fileName,
            mimeType: type.mime,
            sizeBytes: file.buffer.length,
            sha256,
            storageKey,
            description: dto.description?.trim() || null,
            uploadedById: user.id,
          },
          select: SELECT,
        });
        await tx.auditLog.create({
          data: {
            clinicId: user.clinicId,
            userId: user.id,
            action: 'medical_record.attachment_upload',
            entity: 'Patient',
            entityId: patientId,
            ipAddress: ip,
            metadata: { attachmentId: row.id, sizeBytes: row.sizeBytes, mimeType: row.mimeType }, // nunca o nome do arquivo
          },
        });
        return row;
      });
    } catch (e) {
      await this.storage.remove(storageKey); // não deixa arquivo órfão
      throw e;
    }
  }

  async list(user: TenantUser, patientId: string, ip?: string) {
    await this.assertPatient(user, patientId);
    const items = await this.prisma.recordAttachment.findMany({
      where: { clinicId: user.clinicId, patientId },
      orderBy: { createdAt: 'desc' },
      select: SELECT,
    });
    await this.audit(user, 'medical_record.attachment_list', patientId, ip, { returned: items.length });
    return items;
  }

  async download(user: TenantUser, patientId: string, id: string, ip?: string) {
    const row = await this.prisma.recordAttachment.findFirst({ where: { id, clinicId: user.clinicId, patientId } });
    if (!row) throw new NotFoundException('Anexo não encontrado');

    let data: Buffer;
    try {
      data = await this.storage.get(row.storageKey);
    } catch (e) {
      this.logger.error(`Arquivo do anexo ${row.id} ausente no armazenamento: ${(e as Error).message}`);
      throw new InternalServerErrorException('Arquivo indisponível. Contate o suporte.');
    }
    if (createHash('sha256').update(data).digest('hex') !== row.sha256) {
      this.logger.error(`Integridade violada no anexo ${row.id} (sha256 diferente)`);
      throw new InternalServerErrorException('Arquivo corrompido. Contate o suporte.');
    }
    await this.audit(user, 'medical_record.attachment_read', patientId, ip, { attachmentId: row.id });
    return { data, fileName: row.fileName, mimeType: row.mimeType };
  }

  private async assertPatient(user: TenantUser, patientId: string) {
    const p = await this.prisma.patient.findFirst({ where: { id: patientId, clinicId: user.clinicId }, select: { id: true } });
    if (!p) throw new NotFoundException('Paciente não encontrado');
  }

  private audit(user: TenantUser, action: string, patientId: string, ip: string | undefined, metadata: Record<string, unknown>) {
    return this.prisma.auditLog.create({
      data: { clinicId: user.clinicId, userId: user.id, action, entity: 'Patient', entityId: patientId, ipAddress: ip, metadata: metadata as never },
    });
  }
}
