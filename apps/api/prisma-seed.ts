import { Role } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { createPrismaClient } from './src/prisma/prisma.service';

/**
 * Cria o superadministrador da plataforma.
 * Uso: SUPERADMIN_EMAIL=... SUPERADMIN_PASSWORD=... pnpm db:seed
 */
async function main() {
  const prisma = createPrismaClient();
  const email = process.env.SUPERADMIN_EMAIL?.toLowerCase();
  const password = process.env.SUPERADMIN_PASSWORD;
  if (!email || !password || password.length < 12) {
    throw new Error('Defina SUPERADMIN_EMAIL e SUPERADMIN_PASSWORD (mínimo 12 caracteres)');
  }
  await prisma.user.upsert({
    where: { email },
    update: {},
    create: { email, name: 'Superadministrador', role: Role.SUPER_ADMIN, passwordHash: await bcrypt.hash(password, 12) },
  });
  console.log(`Superadministrador pronto: ${email}`);
  await prisma.$disconnect();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
