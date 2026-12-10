# Fluxo oficial: GitHub-first

Cada entrega começa com um roadmap no Notion: objetivo, critérios de aceite, tarefas e riscos. Criar branch e PR, executar CI, corrigir falhas na branch e registrar evidências no Notion. Somente integrar na main quando os checks do commit atual estiverem verdes e critérios atendidos. Validar deploy de homologação antes de produção. Não fazer push direto na main. Ambiente local é opcional.

# Desenvolvimento local
Node.js 22 (nvm use), npm e Docker Compose.
```bash
cp .env.example .env
# substitua JWT_SECRET por um segredo aleatório local
docker compose up -d --wait
npm ci
npm run prisma:generate
npm exec -- prisma migrate deploy
npm run start:dev
```
API: http://localhost:3001. Execute migrations apenas contra a base local confirmada.

## Login Google e recuperação de senha
Crie um OAuth Client ID do tipo Web no Google Cloud Console. Configure as origens JavaScript autorizadas para os domínios usados pelo app. Use o mesmo Client ID em `GOOGLE_CLIENT_ID` (API) e `NEXT_PUBLIC_GOOGLE_CLIENT_ID` (app). O servidor valida a credencial Google, a audiência e o e-mail verificado antes de criar ou vincular uma conta. Novas contas Google informam telefone antes do cadastro.

Para recuperação, configure `RESEND_API_KEY`, `PASSWORD_RESET_FROM` (domínio verificado no Resend) e `PASSWORD_RESET_APP_URL` (origem HTTPS do app). Sem essas variáveis, a solicitação permanece indisponível. Tokens expiram em 20 minutos e são de uso único.
## Validação
```bash
npm run prisma:generate
npm run test:ci
npm run test:e2e -- --runInBand
npm run build
```
Os testes HTTP usam serviço mockado; não validam o PostgreSQL real. O build gera Prisma Client, sem alterar banco.
## Vercel
Confirme suporte ao NestJS, configure DATABASE_URL e JWT_SECRET exclusivamente no ambiente correspondente, com banco Preview separado de produção. Migrations são uma operação explícita, nunca parte do build. Configure CORS para a origem de homologação antes do deploy. Exija CI verde e teste HTTP real antes de promover. Não reutilize o banco de produção em Preview.
