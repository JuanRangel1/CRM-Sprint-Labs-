FROM node:22-alpine AS build
WORKDIR /app
RUN apk add --no-cache openssl && corepack enable
COPY pnpm-workspace.yaml package.json ./
COPY packages/types/package.json packages/types/
COPY apps/worker/package.json apps/worker/
RUN pnpm install --filter @crmclinicas/worker... --no-frozen-lockfile
COPY packages/types packages/types
COPY prisma prisma
COPY apps/worker apps/worker
RUN pnpm --filter @crmclinicas/types build \
 && pnpm --filter @crmclinicas/worker prisma:generate \
 && pnpm --filter @crmclinicas/worker build

FROM node:22-alpine
WORKDIR /app
RUN apk add --no-cache openssl && corepack enable
ENV NODE_ENV=production
COPY --from=build /app /app
CMD ["node", "apps/worker/dist/index.js"]
