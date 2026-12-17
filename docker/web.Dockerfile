FROM node:22-alpine AS build
WORKDIR /app
RUN corepack enable
COPY pnpm-workspace.yaml package.json ./
COPY apps/web/package.json apps/web/
RUN pnpm install --filter @crmclinicas/web... --no-frozen-lockfile
COPY apps/web apps/web
ENV NEXT_TELEMETRY_DISABLED=1
RUN pnpm --filter @crmclinicas/web build

FROM node:22-alpine
WORKDIR /app
RUN corepack enable
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1
COPY --from=build /app /app
EXPOSE 3000
# API_URL (URL interna da API) é lida em tempo de execução pelo BFF; cookies de sessão são Secure em produção (use HTTPS na frente).
CMD ["pnpm", "--filter", "@crmclinicas/web", "start"]
