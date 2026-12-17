import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Role } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/configure-app';
import { PrismaService } from '../src/prisma/prisma.service';

export async function createApp() {
  process.env.NODE_ENV = 'test';
  process.env.JWT_ACCESS_SECRET ??= 'test-secret-test-secret-test-secret-123';
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  const app = moduleRef.createNestApplication();
  configureApp(app);
  await app.init();
  return { app, prisma: app.get(PrismaService) };
}

export async function resetDb(prisma: PrismaService) {
  await prisma.$executeRawUnsafe(
    'TRUNCATE TABLE audit_logs, financial_transactions, medical_record_entries, appointments, patients, professionals, refresh_tokens, password_reset_tokens, users, clinics RESTART IDENTITY CASCADE',
  );
}

let counter = 0;

export interface Tenant {
  clinicId: string;
  ownerToken: string;
  ownerRefresh: string;
  ownerEmail: string;
}

export async function registerClinic(app: INestApplication, label: string): Promise<Tenant> {
  counter += 1;
  const ownerEmail = `owner-${label}-${counter}@example.com`.toLowerCase(); // a API normaliza e-mails para minúsculas
  const res = await request(app.getHttpServer())
    .post('/auth/register')
    .send({
      clinicName: `Clínica ${label}`,
      clinicEmail: `clinica-${label}-${counter}@example.com`,
      ownerName: `Dono ${label}`,
      ownerEmail,
      password: 'Senha1234',
    })
    .expect(201);
  return {
    clinicId: res.body.clinic.id,
    ownerToken: res.body.accessToken,
    ownerRefresh: res.body.refreshToken,
    ownerEmail,
  };
}

/** Cria um usuário de equipe direto no banco (ainda não há endpoint de convite) e faz login. */
export async function createStaffAndLogin(
  app: INestApplication,
  prisma: PrismaService,
  clinicId: string,
  role: Role,
  extraPermissions: string[] = [],
): Promise<string> {
  counter += 1;
  const email = `staff-${role.toLowerCase()}-${counter}@example.com`;
  await prisma.user.create({
    data: {
      clinicId,
      email,
      name: `Staff ${role}`,
      role,
      extraPermissions,
      passwordHash: await bcrypt.hash('Senha1234', 4),
    },
  });
  const res = await request(app.getHttpServer()).post('/auth/login').send({ email, password: 'Senha1234' }).expect(200);
  return res.body.accessToken;
}

export const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
