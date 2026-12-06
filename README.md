# CRMCLINICAS

Plataforma SaaS multi-tenant para gestão de clínicas. Monorepo PNPM.

## Status

| Parte | Estado |
|---|---|
| Monorepo, Docker Compose (Postgres 16, Redis 7) | pronto |
| Schema Prisma multi-tenant | pronto (migrations `init` e `rls` em `prisma/migrations`) |
| API NestJS: auth, RBAC, tenant, pacientes, profissionais, agendamentos | pronto |
| Testes: 209 e2e (Postgres/Redis reais), 82 unitários da API, 98 do worker | verdes localmente; CI ainda não executado |
| Playwright (`e2e/`): cadastro da clínica, paciente (edição, LGPD), agenda (conflito de horário), financeiro (receber e estornar), equipe (convite), auditoria e relatórios, confirmação pelo link, convênios, anexos, plano, estoque, lotes e rastreabilidade, minha conta, consentimento de mensagens, painel, faturamento, recuperação de senha e prontuário (convite → profissional → registro e adendo) | 23 testes, verdes localmente (API com papel `crm_app`); `pnpm test:browser`. Os testes leem os links de e-mail na fila Redis (o worker não roda neles) |
| Row-Level Security (`prisma/rls/`) | pronto; 70 e2e verdes com papel sem bypass |
| `apps/web` (Next.js 16): login, cadastro, recuperação de senha, painel, pacientes, profissionais, agenda | pronto; build de produção e fluxo de sessão verificados |
| Gestão de equipe: convite por e-mail, papéis, permissões extras, desativação (`/users`, tela `/team`) | pronto; regras de hierarquia testadas, e2e executado localmente (verde) |
| Prontuário: registros imutáveis com adendo, auditoria de cada acesso (`/patients/:id/records`, tela `/patients/[id]`) | pronto; e2e executado localmente (verde) |
| Financeiro: lançamentos de receita/despesa, resumo mensal, gráfico (`/finance/*`, tela `/finance`) | pronto; regras testadas, e2e executado localmente (verde) |
| `apps/worker` (BullMQ): envio de e-mails por SMTP com retry e lembretes de consulta 24h antes | pronto; testado contra Redis real (retry, backoff, payload inválido, lembrete sem duplicar) |
| CI (GitHub Actions) com Postgres e Redis reais, rodando todos os e2e | pronto; ainda não executado (precisa do primeiro push) |

### E-mails e lembretes (worker)

A API **não envia e-mail**: ela coloca um job na fila `mail` (Redis) e o `apps/worker` entrega por SMTP genérico (`nodemailer`; serve Resend, SES, SendGrid, Mailgun…). Cada job tem 5 tentativas com backoff exponencial; payload inválido é descartado sem retry. Se o Redis cair, a requisição do usuário **não falha** (o erro vai para o log) e o convite pode ser reenviado na tela de Equipe. Em produção o link nunca é registrado em log, e `SMTP_HOST` é obrigatório (o worker se recusa a subir sem ele, para não "consumir" e-mails sem entregá-los). Sem `SMTP_HOST`, fora de produção, as mensagens só aparecem no log do worker.

A cada 15 min (`REMINDER_SCAN_MINUTES`) o worker procura consultas agendadas ou confirmadas que começam entre 2h e 24h, cujo paciente tem e-mail, e envia **um** lembrete por consulta. A reivindicação é atômica (`reminderSentAt`), então vários workers ou varreduras simultâneas não duplicam o envio. O horário no e-mail usa o fuso da clínica (`timezone`, padrão `America/Sao_Paulo`).

**Confirmação pelo paciente.** Se o worker tiver `WEB_URL` (URL pública do web), o lembrete leva o botão "Confirmar ou cancelar", que abre `/c/<token>` (sem login). O token é `<clinicId>.<32 bytes aleatórios>`: só o **hash** fica no banco (`confirmationTokenHash`) e o `clinicId` serve apenas para abrir o contexto de RLS. Regras: abrir o link (GET) nunca altera nada, porque leitores de e-mail e antivírus abrem links sozinhos; quem confirma ou cancela é um clique (POST). A página só mostra primeiro nome, profissional, clínica e horário, nunca telefone, e-mail ou CPF. Confirmar só vale para consulta agendada; cancelar, para agendada ou confirmada; depois que a consulta passa, ou que a clínica a conclui, o link devolve 410. Token malformado, desconhecido ou de outra clínica responde sempre 404. Cada ação gera evento de auditoria (`appointment.confirmed_by_patient`, `appointment.canceled_by_patient`) e os endpoints públicos têm limite de 20 requisições por minuto. Sem `WEB_URL`, o lembrete sai sem link.

**Aviso de validade do estoque.** Na mesma varredura, o worker envia **no máximo um e-mail por dia por clínica** com os lotes de estoque vencidos e os que vencem em até 30 dias, para os usuários ativos **proprietário, administrador e gerente**. Só sai depois de `STOCK_ALERT_HOUR` (padrão 7h) no horário **local da clínica**, e só quando há algo a avisar. A reivindicação é atômica (`clinics.stockAlertSentOn`, migration `20261129000200_stock_expiry_alert`): vários workers não duplicam, e se o enfileiramento falha a marca é devolvida para a varredura seguinte tentar de novo. O e-mail traz item, lote, quantidade e validade (até 20 linhas de cada, com o total), nunca dados de pacientes, e o link para a tela de Estoque se houver `WEB_URL`. Vencido = validade anterior a hoje. **Cada pessoa escolhe** se recebe: tela *Minha conta* (clique no nome, no topo) ou `PATCH /auth/me/preferences` `{ stockExpiryEmails }` (padrão ligado; `users.stockExpiryEmails`, migration `20261130000000_user_stock_expiry_pref`). A preferência é sempre da própria conta, e quem tem `clinic:manage` (proprietário, administrador) pode **desligar o aviso para a clínica toda** em *Minha conta* → Configurações da clínica, ou por `PATCH /clinic/settings` `{ stockAlertsEnabled }` (`clinics.stockAlertsEnabled`, migration `20261202000000_clinic_stock_alerts_enabled`; auditado como `clinic.settings_changed`). Desligado, o worker nem varre a clínica. O worker precisa do papel `crm_worker` (BYPASSRLS), como já era para os lembretes. Falha nessa varredura não derruba a de lembretes.

**Canais.** Hoje só e-mail está implementado. WhatsApp e SMS exigem conta e chaves de um provedor (Twilio, Zenvia, API oficial do WhatsApp…) e ficaram de fora; o link de confirmação já funciona para qualquer canal.

O Redis guarda links com token de uso único enquanto o job não é entregue: **nunca o exponha à internet**.

### Financeiro

Valores em **centavos inteiros** (nunca ponto flutuante). Exige `finance:read` / `finance:write` (proprietário, admin e financeiro por padrão). Lançamentos não são apagados: cancelam-se; um lançamento **pago** não muda valor nem vencimento e não volta a pendente (estorno = cancelar e lançar de novo). Cancelados não entram em nenhum total. O resumo mensal usa a data de vencimento e separa recebido, a receber, pago e a pagar, com saldo realizado e previsto. Toda criação e alteração vai para o log de auditoria.

### Prontuário

Exige `medical_records:read` / `medical_records:write`: por padrão só o papel Profissional; os demais (inclusive o proprietário) só com autorização específica concedida na tela de Equipe. Não há rotas de edição nem exclusão: correção é feita por **adendo**, que preserva o original. Toda leitura e escrita gera linha em `audit_logs` (quem, qual paciente, quando, IP) sem copiar o conteúdo clínico. Prontuário de paciente de outra clínica responde 404.

### LGPD (privacidade do paciente)
- `GET /patients/:id/export`: exporta cadastro, consultas e lançamentos do titular; o prontuário só entra se o usuário também tiver `medical_records:read`. Auditado (`privacy.export`).
- `POST /patients/:id/anonymize` (`{ reason, confirm: true }`): remove nome, CPF, contatos, endereço e observações, e apaga o texto livre das consultas; marca `anonymizedAt`. **Irreversível.** Prontuário e lançamentos financeiros são mantidos (guarda legal), sem vínculo com a identidade. Auditado (`privacy.anonymize`, com o motivo).
- Ambas exigem a permissão `privacy:manage` (proprietário e administrador). Migration `20261125000200_patient_anonymized`.
- Telas: na ficha do paciente, "Editar cadastro" (`patients:update`) e o painel "Privacidade (LGPD)" (`privacy:manage`), com exportação em JSON e anonimização com motivo e digitação do nome para confirmar.
- Fora do escopo por enquanto: descrição dos lançamentos financeiros pode citar o paciente em texto livre, e logs de auditoria antigos ficam como estão.

### Auditoria e relatórios
- `GET /audit` (`audit:read`, proprietário e administrador): trilha da própria clínica com filtros por ação, paciente, usuário e período, paginada, com nome do autor e do paciente. Nunca traz o conteúdo do prontuário. Só leitura. `GET /audit/actions` alimenta o filtro. Tela: **Auditoria** no menu.
- `GET /reports/overview?from&to` (`reports:read`, máximo 366 dias): consultas por situação, por dia (no fuso da clínica) e por profissional, taxa de faltas (faltas ÷ concluídas + faltas), taxa de cancelamento e novos pacientes. Tela: painel (dashboard), com período de 7, 30 ou 90 dias.
- Eventos registrados: prontuário (leitura e escrita), LGPD (exportar, anonimizar), segurança (`auth.login`, `auth.login_failed`, `auth.login_blocked`, `auth.account_locked`, `auth.password_reset`), equipe (convidar, alterar, reenviar convite), financeiro (criar e alterar lançamento) e cadastro da clínica. A trilha de segurança nunca grava senha nem o e-mail digitado; login com e-mail inexistente e contas de superadmin (sem clínica) não geram evento. Gravar a auditoria de login é melhor-esforço: se falhar, o login não é derrubado.

### Anexos do prontuário
- `POST /patients/:id/attachments` (multipart, campo `file`, opcionais `description` e `recordEntryId`; `medical_records:write`), `GET /patients/:id/attachments` e `GET /patients/:id/attachments/:attachmentId/download` (`medical_records:read`). Não há editar nem apagar: anexo é prontuário e segue a mesma imutabilidade.
- **Segurança do arquivo:** só PDF, PNG, JPEG e WebP, até 10 MB, e o tipo é decidido pelos **bytes** (um HTML ou script renomeado para `.pdf` é recusado com 415). SVG e HTML ficam de fora de propósito, porque executam script no navegador. O nome é higienizado e a extensão vem do conteúdo. O download é sempre `attachment`, com `nosniff` e `no-store`, e confere o SHA-256 gravado: arquivo adulterado no armazenamento não é entregue (500).
- **Armazenamento:** interface `FileStorage` com driver de disco (`STORAGE_DIR`). A chave é `<clinicId>/<uuid>`, gerada pelo servidor e validada contra path traversal; nunca sobrescreve. No Docker, o volume `uploads` guarda os arquivos: **faça backup dele junto com o banco**. S3/GCS ainda não existem: entram implementando a mesma interface.
- O banco guarda só metadados (tabela `record_attachments`, sob RLS). A auditoria registra envio, listagem e download (`medical_record.attachment_*`) sem nome de arquivo. A exportação LGPD inclui os **metadados** dos anexos (não os arquivos).
- Fora do escopo por enquanto: antivírus, miniaturas/visualização no navegador e arquivos acima de 10 MB.
- **Armazenamento:** disco local por padrão; com `S3_BUCKET` usa S3 ou compatível (`S3_REGION`, `S3_ENDPOINT`, `S3_FORCE_PATH_STYLE`, `S3_PREFIX`; credenciais pela cadeia padrão da AWS). O driver S3 grava sem sobrescrever (`If-None-Match: *`) e com SSE-S3; o bucket deve ser **privado**, pois o download sempre passa pela API. **Testado só com cliente falso (unitário): nunca rodei contra um S3/MinIO real**, valide num bucket de homologação antes de produção.

### Estoque
- Itens (`stock_items`: nome único por clínica, SKU, unidade, saldo, estoque mínimo) e livro-razão imutável (`stock_movements`: tipo, variação com sinal, saldo resultante, motivo, autor). Não há DELETE de item (desativa) nem edição de movimentação, e **o saldo só muda por movimentação**: criar/editar item não aceita `quantity`.
- `GET /stock/items` (`stock:read`; `q`, `lowOnly`, `includeInactive`; cada item traz `low` = saldo no mínimo ou abaixo, só quando há mínimo > 0), `POST /stock/items`, `PATCH /stock/items/:id`, `POST /stock/items/:id/movements` (`stock:manage`) e `GET /stock/items/:id/movements` (paginado, autor só pelo nome).
- Movimentos: `IN` e `OUT` (quantidade > 0) e `ADJUST` (informa o **saldo contado**; a diferença vira a variação; igual ao atual é 400). Saída acima do saldo é **422**. Item inativo não movimenta (409).
- Concorrência: a movimentação trava a linha do item (`FOR UPDATE`) na mesma transação; 15 saídas simultâneas sobre saldo 10 resultam em exatamente 10 sucessos (o teste falha sem o lock). O banco ainda tem `CHECK (quantity >= 0)`.
- Permissões: proprietário, administrador e gerente gerenciam; recepção e profissional só consultam; financeiro não vê. Tabelas sob RLS (migration `20261129000000_stock`). Tela **Estoque** no menu, com alerta de estoque baixo e histórico.
- Fora do escopo: consumo automático por atendimento, fornecedores, pedidos de compra e custo/valor do estoque.

#### Lotes e validade
- Opcionais: item sem lote funciona como antes. `IN` aceita `lotCode` (+ `expiresAt`, yyyy-mm-dd, que exige o lote e não pode estar no passado); o lote é criado na primeira entrada e somado nas seguintes (validade divergente: 409). O saldo do item **inclui** os lotes; a diferença é saldo sem lote.
- `OUT` sem `batchId` é **FEFO** (primeiro que vence, primeiro que sai): lotes com validade mais próxima, depois lotes sem validade, depois o saldo sem lote; uma saída pode atravessar lotes e gera uma linha do histórico por lote (a resposta traz a variação total e `movements`). **Lote vencido nunca sai automaticamente** (vence a partir do dia seguinte à validade, no fuso da clínica): o descarte é um `OUT` com `batchId`, que vale também para lote específico. Com só lotes vencidos, a saída é 422 dizendo quanto há utilizável.
- `ADJUST` com `batchId` ajusta o lote (o item acompanha a diferença); sem `batchId`, o saldo contado não pode ficar abaixo do total em lotes (422).
- `GET /stock/items/:id/batches` (lotes com saldo, com `expired` e `daysLeft`) e `GET /stock/expiring?days=30` (0 a 365; vencidos e a vencer, só itens ativos). Tabela `stock_batches` sob RLS (migration `20261129000100_stock_batches`) e `CHECK (quantity >= 0)`. A tela mostra os lotes, o campo de lote/validade na entrada e o painel de vencimento.
- Mesma trava de linha do item: saídas FEFO simultâneas não consomem o mesmo saldo (teste falha sem o lock; também falha se o lote vencido deixar de ser excluído).
- Ainda não há: recebimento por nota/fornecedor nem rastreio por paciente (qual lote foi usado em quem). O aviso por e-mail está na seção do worker.

### Convênios
- `GET /insurances` (`insurances:read`; todos os papéis de clínica; `?includeInactive=true` inclui os inativos), `POST /insurances` e `PATCH /insurances/:id` (`insurances:manage`: proprietário, administrador e gerente). Não há DELETE: convênio **desativa**, e os pacientes mantêm o vínculo histórico. Nome único por clínica (409).
- O paciente ganha `insuranceId` e `insuranceCardNumber`. O convênio precisa ser **da mesma clínica** (404 caso contrário) e `null` remove o vínculo. A anonimização LGPD apaga carteirinha e vínculo.
- A tabela `insurances` está sob RLS, como as demais tabelas de clínica. Telas: **Convênios** no menu, campos de convênio e carteirinha no cadastro e na edição do paciente.
- Ainda não há cobrança por convênio (guias TISS, glosas, repasse) nem tabela de preços por convênio: hoje é só o cadastro e o vínculo.

### Planos, limites e plataforma
- Planos (`src/plans/plans.ts`, único lugar para ajustar valores): TRIAL (14 dias: 5 usuários, 3 profissionais, 100 pacientes, 200 MB), STARTER (5/5/1.000/2 GB), PRO (20/30/20.000/20 GB) e ENTERPRISE (ilimitado). Contam usuários ativos, profissionais ativos, pacientes ativos e o tamanho dos anexos. **Os números são valores de lançamento escolhidos por mim, não vieram do briefing: confirme os planos comerciais.**
- Só **criação** é limitada: convite de usuário, profissional, paciente e anexo. Ao exceder o limite ou com o teste vencido a API responde **402** (`code`: `PLAN_LIMIT` ou `TRIAL_EXPIRED`, mais `resource` e `limit`). Leitura, agenda, prontuário e financeiro seguem funcionando: a clínica nunca perde o acesso aos próprios dados.
- Verificação e criação rodam na mesma transação, sob lock consultivo por clínica e recurso: criações simultâneas não ultrapassam o limite (há teste de concorrência; sem o lock ele falha).
- `GET /plan` (`clinic:read`): plano, fim do teste e uso versus limite. Tela **Plano** (proprietário) e aviso no topo quando o teste está a 3 dias do fim ou terminou.
- **Plataforma** (somente SUPER_ADMIN, permissão `platform:manage`, que fica fora de `ALL_PERMISSIONS`: nenhum papel de clínica a recebe nem como permissão extra): `GET /platform/clinics` (busca `q`, filtros `plan`/`status`, paginado, com **contagens** de uso, nunca conteúdo) e `PATCH /platform/clinics/:id` (`plan`, `status`, `trialEndsAt`; registra `platform.clinic_updated` na auditoria da clínica). Suspender derruba o acesso na hora. O superadmin continua sem acesso a rotas de dados de clínica.
- Não há cobrança nem gateway de pagamento: a mudança de plano é feita pela plataforma (API). Também não há tela de plataforma no front-end, só a API.

### Gestão de equipe

Ninguém atribui ou altera um papel igual ou superior ao próprio (o proprietário só é alterado por ele mesmo, e só no nome). Permissões extras (ex.: prontuário para recepcionista) só podem ser concedidas pelo proprietário ou por quem já as possui. O convidado recebe um link para definir a senha (72 h); desativar um usuário encerra suas sessões na hora. Convites e alterações ficam no log de auditoria.

### Front-end

```bash
cp apps/web/.env.example apps/web/.env.local   # API_URL=http://localhost:3001
pnpm dev:web                                    # http://localhost:3000
```

O navegador só fala com `/api/*` (mesma origem). Essa rota do Next guarda os tokens em **cookies httpOnly**, renova o acesso com rotação de refresh token no servidor e exige `Origin` igual ao host nas escritas (proteção CSRF). Os tokens nunca ficam acessíveis ao JavaScript da página.

## Como rodar

Requer **Node ≥ 22.9** e PNPM 10. O `.env` da raiz é lido pela API, pelo worker e pelos comandos do Prisma (variáveis já definidas no ambiente têm prioridade).

```bash
cp .env.example .env
pnpm install                  # também compila o pacote @crmclinicas/types
pnpm infra:up                 # Postgres + Redis
pnpm db:generate
pnpm db:migrate -- --name init   # gera e aplica a migration inicial (versione a pasta prisma/migrations)
pnpm dev:api                  # http://localhost:3001  |  Swagger em /docs
pnpm dev:worker               # em outro terminal: e-mails e lembretes
pnpm dev:web                  # em outro terminal: http://localhost:3000
```

**Docker Compose (API + worker + Postgres + Redis).** `docker compose up --build` sobe tudo (inclui o web em `:3000`; os cookies de sessão são `Secure` em produção, então coloque HTTPS na frente — `localhost` funciona no Chrome). Na 1ª inicialização do volume, `docker/initdb/01-roles.sh` cria os papéis `crm_app` (API, **sujeito à RLS**) e `crm_worker` (BYPASSRLS), com as senhas de `CRM_APP_PASSWORD` e `CRM_WORKER_PASSWORD` (**troque em produção**). O dono do banco (`POSTGRES_USER`) é usado só pelas migrations (`MIGRATE_DATABASE_URL`, aplicadas ao subir a API). Em `NODE_ENV=production` a API **recusa subir** se conectar com superusuário ou BYPASSRLS, para a segunda barreira de isolamento nunca ficar desligada sem ninguém perceber. Há um `.dockerignore` (sem ele, `node_modules` e `.env` do host entrariam na imagem). **Não verificado:** as três imagens (API, worker e web) nunca foram construídas (o registry Docker é inacessível no ambiente em que desenvolvi); só validei o `docker compose config`, o script de papéis (num Postgres temporário, com migrations e RLS) e a trava de produção por teste. Antes de usar, rode `docker compose build` e suba uma vez.

Superadministrador da plataforma:

```bash
SUPERADMIN_EMAIL=voce@empresa.com SUPERADMIN_PASSWORD='uma-senha-longa-123' pnpm db:seed
```

Testes:

```bash
pnpm --filter @crmclinicas/api test        # unitários da API
pnpm --filter @crmclinicas/worker test     # unitários do worker
REDIS_URL=redis://127.0.0.1:6379/15 pnpm --filter @crmclinicas/worker test   # + integração com Redis real
REDIS_URL=redis://127.0.0.1:6379/15 DATABASE_URL=...teste... pnpm test:e2e   # e2e da API
```

Os e2e **truncam as tabelas** e as suítes com `REDIS_URL` **esvaziam o banco 15 do Redis**: use um banco de teste e nunca aponte para dados reais. Sem `REDIS_URL`, as suítes de Redis são ignoradas. O CI (`.github/workflows/ci.yml`) roda tudo isso com Postgres e Redis reais.

## Como o isolamento por clínica funciona

1. O JWT carrega **só o `sub`**. A cada requisição o `JwtAuthGuard` recarrega o usuário do banco e obtém `clinicId`, papel e status da clínica de lá. Suspender uma clínica ou desativar um usuário vale na hora.
2. `PermissionsGuard` (global) exige clínica vinculada e as permissões de `@RequirePermissions(...)`.
3. Todo serviço recebe o `TenantUser` e inclui `clinicId` em **todas** as consultas. Escritas por id usam `updateMany` com `clinicId` no `where`: id de outra clínica resulta em 404.
4. DTOs não têm `clinicId`; `ValidationPipe` com `forbidNonWhitelisted` rejeita o campo se o cliente enviar.
5. Referências cruzadas (agendamento → paciente/profissional) são validadas contra a clínica do usuário.

6. **Row-Level Security no Postgres (segunda barreira).** `prisma/rls/rls.sql` ativa `FORCE ROW LEVEL SECURITY` e a política `tenant_isolation` em pacientes, profissionais, agendamentos, prontuário e financeiro: a linha só existe para quem tem `app.clinic_id` igual ao seu `clinicId`; sem contexto, nenhuma linha (default-deny). A API define o contexto por requisição (middleware + `JwtAuthGuard` + extensão do Prisma em `prisma/prisma.service.ts`); para atomicidade entre várias operações use `prisma.tenantTx(clinicId, tx => ...)`.
   - **Em produção a API precisa conectar com um papel sem `BYPASSRLS` e que não seja superusuário** (`prisma/rls/roles.sql` cria `crm_app`; troque as senhas). Como superusuário a RLS é ignorada.
   - O **worker** varre lembretes de todas as clínicas: use o papel `crm_worker` (BYPASSRLS, só DML). Migrações rodam com o dono do banco.
   - As políticas vão na migration `20261125000100_rls` (cópia de `prisma/rls/rls.sql` na época; **tabelas novas ganham a política na própria migration**, e `rls.sql` continua sendo a lista completa e reaplicável). Os papéis são do cluster e ficam fora das migrations: rode uma vez `psql "$ADMIN_DATABASE_URL" -f prisma/rls/roles.sql` **antes** de `prisma migrate deploy`. Verificado: os 70 e2e passam com `crm_app`, e removendo o filtro `clinicId` do código o isolamento continua valendo.
   - Tabelas de autenticação (`users`, `clinics`, tokens, `audit_logs`) ficam fora da RLS porque o login acontece antes de haver clínica.

## Permissões

Papéis: SUPER_ADMIN, OWNER, ADMIN, MANAGER, RECEPTIONIST, PROFESSIONAL, FINANCE (`src/common/permissions.ts`).
Prontuário (`medical_records:*`) só é padrão para PROFESSIONAL; para outros papéis, só via `extraPermissions` do usuário.

## Endpoints atuais

`POST /auth/register|login|refresh|logout|forgot-password|reset-password`, `GET /auth/me|sessions`, `DELETE /auth/sessions/:id`,
`/patients`, `/patients/:id/records`, `/professionals`, `/appointments`, `/finance/summary|transactions`,
`/users`, `POST /users/invite`, `POST /users/:id/resend-invite`, `GET /plan`, `PATCH /auth/me/preferences`, `GET|PATCH /platform/clinics` (superadmin), `/stock/items`, `/stock/expiring`, `GET /health`.

**Lembrete por SMS/WhatsApp (opcional, desligado por padrão).** `MESSAGING_CHANNEL=sms|whatsapp` liga o envio pela Twilio (fila `messages`, mesmas 5 tentativas com backoff; a mesma reivindicação atômica `reminderSentAt` vale para e-mail e mensagem). Só recebe quem tem **consentimento específico e revogável** (`patients.messagingConsent`, migration `20261201000000_patient_messaging_consent`), marcado no cadastro do paciente; conceder e revogar geram auditoria (`patient.messaging_consent_changed`), e a anonimização apaga telefone e consentimento. Com consentimento marcado, o telefone precisa ser celular brasileiro válido (normalizado para E.164 `+55DD9XXXXXXXX`); o log mostra o número mascarado. Limites conhecidos, que você deve avaliar antes de usar em produção:
- O driver da Twilio foi testado **somente com `fetch` simulado**; nunca rodou contra a API real nem com credenciais reais.
- WhatsApp iniciado pela empresa fora da janela de 24h exige **template aprovado** na Meta (`TWILIO_WHATSAPP_CONTENT_SID`).
- SMS com acentos usa UCS-2 (segmentos menores, custo maior).
- Só celulares brasileiros; sem recibos de entrega.
- **Resposta "SAIR"** (também PARAR, STOP, DESCADASTRAR…; só vale a mensagem inteira): webhook `POST /public/messaging/inbound` (form da Twilio), protegido pela assinatura `X-Twilio-Signature` (HMAC-SHA1, validada em tempo constante; 401 se inválida; 404 se `TWILIO_AUTH_TOKEN`/`TWILIO_WEBHOOK_URL` não estiverem definidos). A mensagem só traz o telefone, então a função SQL `revoke_messaging_consent_by_phone` (migration `20261201000100_inbound_opt_out`, `SECURITY DEFINER`) abre o contexto de RLS de cada clínica e revoga o consentimento **em todas as clínicas** que tenham aquele celular, com auditoria (`via: inbound_opt_out`). Testado com assinaturas calculadas localmente (e conferidas com `openssl`), nunca com a Twilio real. Atenção: a Twilio também aplica o próprio bloqueio de STOP no número de origem.
- A escolha da Twilio foi minha (não foi definido provedor); trocar exige só reimplementar a interface `Messenger`.

- `scripts/check-migrations.sh` aplica todas as migrations e o RLS num banco novo e compara o esquema com o banco de teste (conferido: idêntico). O CI roda esse script depois do `prisma migrate deploy` (o que também compara o resultado do Prisma com o SQL puro; ainda não executado no CI); ele não substitui `prisma migrate deploy`.

**Rastreabilidade de lote.** Na saída de estoque, `patientId` (opcional, só em saídas) registra quem recebeu o material (`stock_movements.patientId`, migration `20261202000100_stock_movement_patient`). Consultas: `GET /stock/batches/:id/usage` (recall: quem recebeu um lote) e `GET /stock/patients/:patientId/usage` (lote e validade de cada material de um paciente); ambas mostram dados de paciente, então exigem **`stock:read` e `patients:read`** e cada leitura é auditada (`stock.batch_usage_read`, `stock.patient_usage_read`). Vincular exige `patients:read`, paciente da própria clínica (404 caso contrário) e não anonimizado (409). A exportação LGPD do paciente inclui `stockUsage`. Após a anonimização, o vínculo permanece (obrigação de rastreio), mas sem identidade: nome e telefone já foram removidos. Na tela de Estoque: seletor "Paciente (opcional)" na saída e botão "Quem recebeu" em cada lote. Limites: não há vínculo com a consulta nem com o prontuário, o seletor tem busca por nome/CPF e mostra até 20 resultados, e nenhum papel atual tem estoque sem pacientes (a regra dupla é defesa em profundidade).

**Antivírus nos anexos.** Com `CLAMD_HOST` (e `CLAMD_PORT`, padrão 3310) a API envia cada arquivo ao ClamAV pelo protocolo `INSTREAM` antes de gravá-lo: infectado vira 422 e fica na auditoria (`medical_record.attachment_rejected_malware`, com assinatura e SHA-256, nunca o nome do arquivo); se o clamd não responde, o envio é recusado (503, falha fechado), a menos que `CLAMD_FAIL_OPEN=true`. Sem `CLAMD_HOST` nada é verificado (comportamento anterior). **Testado só contra um clamd falso que implementa o protocolo** (blocos de 64 KiB, respostas OK/FOUND/ERROR, servidor fora do ar); nunca contra um ClamAV real, e não há serviço ClamAV no compose. Só os anexos novos são verificados; os já gravados não são reanalisados.

**Faturamento por convênio** (`/billing`, permissões `finance:read`/`finance:write`; migration `20261202000200_insurance_claims`, tabela `insurance_claims` com RLS e CHECK de valores). Controle interno das guias de cobrança: rascunho → enviada → paga (valor pago ≤ cobrado; a diferença é a **glosa**) ou negada (motivo obrigatório; pode ser reenviada como recurso); cancelada e paga são finais; não há exclusão. Regras: o paciente precisa ter aquele convênio, convênio inativo ou de outra clínica é recusado, uma consulta tem no máximo uma guia, só guias em rascunho se editam, mudanças de status são condicionais ao status anterior (envios simultâneos: só um vence) e tudo é auditado (`billing.claim_*`). `GET /billing/summary?competence=aaaa-mm` totaliza por convênio: cobrado, pago, glosa e em aberto. **Isto NÃO é o faturamento TISS:** não gera o XML da ANS, não valida códigos TUSS (texto livre), não importa retorno/demonstrativo de pagamento das operadoras, e lotes de envio são só agrupamento interno. Há exportação em planilha: `GET /billing/claims/export?competence=aaaa-mm[&insuranceId=]` (CSV com `;`, vírgula decimal e BOM para o Excel brasileiro, até 5.000 linhas, auditada como `billing.claims_exported`; textos que começam com `=`, `+`, `-` ou `@` recebem apóstrofo contra injeção de fórmula). Gerar TISS exige o esquema oficial vigente e uma operadora para validar, que não tive como obter aqui.

**Lotes de envio** (`claim_batches`, migration `20261203000100_claim_batches`, com RLS): `POST /billing/batches { insuranceId, competence }` envia de uma vez todas as guias **em rascunho** daquele convênio e competência, agrupadas num lote (total e quantidade gravados; guias já enviadas ou de outra competência ficam de fora; sem rascunhos: 409). A seleção trava as linhas (`FOR UPDATE`): dois lotes simultâneos nunca pegam a mesma guia (retirei a trava de propósito e o teste de concorrência falhou). `PATCH /billing/batches/:id { protocol }` registra o protocolo do convênio; `GET /billing/batches`. Tudo auditado (`billing.batch_created`, `billing.batch_protocol_set`). É agrupamento interno: não gera arquivo para a operadora.

**Saída de estoque vinculada à consulta.** `appointmentId` (opcional, só em saídas) em `POST /stock/items/:id/movements` (migration `20261203000000_stock_movement_appointment`): a consulta define o paciente (se `patientId` também vier, tem de ser o mesmo, senão 400; consulta de outra clínica, 404) e aparece em `GET /stock/patients/:id/usage`. Só pela API: a tela de Estoque ainda escolhe apenas o paciente.

## Notas conhecidas
- Com `@prisma/adapter-pg` 6.19 e `pg` 8.23, consultas com relações dentro de transação interativa (`tenantTx`) disparam o aviso `DeprecationWarning: Calling client.query() when the client is already executing a query`. É interno do Prisma, funciona hoje, e só vira erro no `pg@9`: acompanhar a próxima versão do Prisma antes de atualizar o `pg`.


## Primeira subida em produção (checklist)

1. `cp .env.example .env` e preencha: `JWT_ACCESS_SECRET` (`openssl rand -base64 48`; a API **recusa** subir em produção com segredo curto ou com o valor de exemplo), `POSTGRES_PASSWORD`, `CRM_APP_PASSWORD`, `CRM_WORKER_PASSWORD`, `WEB_URL` (URL pública, HTTPS) e `SMTP_*` (o compose recusa subir sem `SMTP_HOST`).
2. `docker compose up --build -d`. A API aplica as migrations com o dono do banco e só então sobe como `crm_app`; em produção ela se recusa a rodar com papel superusuário/BYPASSRLS.
3. Crie a conta do superadministrador conforme a seção acima e confira `GET /health`.
4. Opcional, cada um por variável de ambiente: S3 para anexos, ClamAV (`CLAMD_HOST`), Twilio (`MESSAGING_CHANNEL`).
5. Ponha um proxy HTTPS na frente do web (`:3000`) e da API; o Redis e o Postgres não devem ficar expostos.

## Estado do projeto na entrega

**Verificado localmente** (Postgres 16 e Redis reais; além disso, reproduzi à mão os passos dos três Dockerfiles numa cópia limpa — `pnpm install`, `prisma generate` e build de API, worker e web — e subi a API em modo produção como `crm_app`, o worker e o web a partir dessa cópia, e confirmei que a API recusa subir como superusuário): 209 testes e2e da API (rodados com o papel dono e com `crm_app`, sujeito à RLS), 82 unitários da API, 98 do worker, 23 testes de navegador (Playwright), `tsc` limpo nos três apps, build de produção do web e checagem de que as migrations reproduzem o esquema (`scripts/check-migrations.sh`).

**Nunca executado — faça antes de qualquer uso real:**
1. Primeiro push, para o CI rodar (`.github/workflows/ci.yml`).
2. `docker compose up --build` (as imagens da API, do worker e do web nunca foram construídas) e, na API, o `prisma migrate deploy` completo.
3. Provedores reais: Twilio (SMS/WhatsApp; WhatsApp fora da janela de 24h exige template aprovado), S3, SMTP e ClamAV foram testados só com simulações.
4. Trocar todas as senhas padrão (`.env`, `CRM_APP_PASSWORD`, `CRM_WORKER_PASSWORD`), colocar HTTPS na frente e revisar com um advogado os textos de consentimento/LGPD.

**Fora do escopo entregue:** faturamento TISS (XML da ANS), cobrança/pagamento de assinatura dos planos, importação de retorno das operadoras, recibos de entrega de mensagens, reanálise de anexos antigos pelo antivírus, escolha da consulta na tela de Estoque. Os limites dos planos são valores de lançamento definidos por mim, não do briefing (que chegou truncado na seção 5).
