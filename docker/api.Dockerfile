FROM node:22-alpine AS build
WORKDIR /app
RUN apk add --no-cache openssl && corepack enable
COPY pnpm-workspace.yaml package.json ./
# O postinstall da raiz compila o pacote types, então o código dele precisa estar presente antes do install.
COPY packages/types packages/types
COPY apps/api/package.json apps/api/
RUN pnpm install --filter @crmclinicas/api... --no-frozen-lockfile
COPY prisma prisma
COPY apps/api apps/api
RUN pnpm --filter @crmclinicas/types build \
 && pnpm --filter @crmclinicas/api prisma:generate \
 && pnpm --filter @crmclinicas/api build

FROM node:22-alpine
WORKDIR /app
RUN apk add --no-cache openssl && corepack enable
ENV NODE_ENV=production
COPY --from=build /app /app
EXPOSE 3001
# Migrations com o dono do banco (MIGRATE_DATABASE_URL); a aplicação sobe com DATABASE_URL (crm_app, sujeito à RLS).
CMD ["sh", "-c", "DATABASE_URL=\"$MIGRATE_DATABASE_URL\" pnpm --filter @crmclinicas/api prisma:deploy && node apps/api/dist/main.js"]
