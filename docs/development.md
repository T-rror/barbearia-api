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
