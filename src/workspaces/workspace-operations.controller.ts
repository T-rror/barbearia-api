import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Get,
  Header,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import {
  IsIn,
  IsInt,
  IsString,
  IsUUID,
  Length,
  Matches,
  Min,
  Max,
} from 'class-validator';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuthenticatedRequest } from '../common/types/authenticated-request';
import { dateTime } from './tenant-booking.policy';
class PeriodDto {
  @Matches(/^\d{4}-\d{2}-\d{2}$/) from: string;
  @Matches(/^\d{4}-\d{2}-\d{2}$/) to: string;
}
class ReceiptDto {
  @IsUUID() id: string;
  @IsUUID() bookingId: string;
  @IsIn(['DINHEIRO', 'PIX_EXTERNO', 'CARTAO_EXTERNO', 'OUTRO']) method: string;
}
class ExpenseDto {
  @IsUUID() id: string;
  @IsInt() @Min(1) @Max(100000000) amountCents: number;
  @IsString() @Length(2, 160) @Matches(/\S/) description: string;
}
class ReversalDto {
  @IsUUID() id: string;
  @IsString() @Length(2, 160) @Matches(/\S/) reason: string;
}
function period(dto: PeriodDto) {
  const valid = (s: string) => {
    const d = new Date(s + 'T12:00:00Z');
    return Number.isFinite(d.getTime()) && d.toISOString().slice(0, 10) === s;
  };
  if (!valid(dto.from) || !valid(dto.to) || dto.to < dto.from)
    throw new BadRequestException('Período inválido.');
  const start = dateTime(dto.from, 0),
    end = dateTime(dto.to, 1440);
  if (end.getTime() - start.getTime() > 93 * 86400000)
    throw new BadRequestException('Selecione até 93 dias.');
  return { gte: start, lt: end };
}
const cashSelect = {
  id: true,
  kind: true,
  amountCents: true,
  description: true,
  method: true,
  bookingId: true,
  reversalOfId: true,
  createdAt: true,
} as const;
@Controller('workspaces/:id')
export class WorkspaceOperationsController {
  constructor(private readonly prisma: PrismaService) {}
  private async owner(
    db: Prisma.TransactionClient,
    id: string,
    userId: string,
  ) {
    if (
      !(await db.workspace.findFirst({
        where: {
          id,
          status: { not: 'SUSPENDED' },
          memberships: { some: { userId, role: 'OWNER' } },
        },
        select: { id: true },
      }))
    )
      throw new NotFoundException();
  }
  private async write(
    id: string,
    userId: string,
    fn: (tx: Prisma.TransactionClient) => Promise<unknown>,
  ) {
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "Workspace" WHERE id=${id}::uuid FOR UPDATE`;
      await this.owner(tx, id, userId);
      return fn(tx);
    });
  }
  @Header('Cache-Control', 'no-store')
  @Get('operations')
  async operations(
    @Req() req: AuthenticatedRequest,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Query() dto: PeriodDto,
  ) {
    const range = period(dto);
    return this.prisma.$transaction(
      async (tx) => {
        await this.owner(tx, id, req.user.id);
        const where = { workspaceId: id, startAt: range },
          cashWhere = { workspaceId: id, createdAt: range };
        const [groups, rows, ledger, cashTotal, clients, team, unpaid] =
          await Promise.all([
            tx.tenantBooking.groupBy({
              by: ['status'],
              where,
              _count: { _all: true },
              _sum: { priceCents: true },
            }),
            tx.tenantBooking.findMany({
              where,
              orderBy: { startAt: 'asc' },
              take: 200,
              select: {
                id: true,
                startAt: true,
                endAt: true,
                serviceName: true,
                professionalName: true,
                priceCents: true,
                status: true,
                user: { select: { name: true, phone: true } },
                cashEntry: {
                  select: { id: true, reversal: { select: { id: true } } },
                },
              },
            }),
            tx.cashEntry.findMany({
              where: cashWhere,
              orderBy: { createdAt: 'desc' },
              take: 200,
              select: { ...cashSelect, reversal: { select: { id: true } } },
            }),
            tx.cashEntry.groupBy({
              by: ['kind'],
              where: cashWhere,
              _sum: { amountCents: true },
              _count: { _all: true },
            }),
            tx.tenantBooking.groupBy({
              by: ['userId'],
              where,
              _count: { _all: true },
              _max: { startAt: true },
              orderBy: { _max: { startAt: 'desc' } },
              take: 100,
            }),
            tx.tenantBooking.groupBy({
              by: ['professionalName', 'status'],
              where,
              _count: { _all: true },
              _sum: { priceCents: true },
            }),
            tx.tenantBooking.findMany({
              where: { workspaceId: id, status: 'CONCLUIDO', cashEntry: null },
              orderBy: { startAt: 'desc' },
              take: 100,
              select: {
                id: true,
                startAt: true,
                serviceName: true,
                professionalName: true,
                priceCents: true,
              },
            }),
          ]);
        const people = await tx.user.findMany({
          where: { id: { in: clients.map((c) => c.userId) } },
          select: { id: true, name: true },
        });
        const counts = Object.fromEntries(
            groups.map((g) => [g.status, g._count._all]),
          ),
          values = Object.fromEntries(
            groups.map((g) => [g.status, g._sum.priceCents || 0]),
          );
        const cash = Object.fromEntries(
          cashTotal.map((g) => [g.kind, g._sum.amountCents || 0]),
        );
        return {
          period: dto,
          counts,
          values,
          cash: {
            receiptsCents: cash.RECEIPT || 0,
            expensesCents: -(cash.EXPENSE || 0),
            adjustmentsCents: cash.REVERSAL || 0,
            netCents: Object.values(cash).reduce((a, b) => a + b, 0),
          },
          bookings: rows,
          ledger,
          clients: clients.map((c) => ({
            name: people.find((p) => p.id === c.userId)?.name || 'Cliente',
            count: c._count._all,
            lastBooking: c._max.startAt,
          })),
          team: team.map((t) => ({
            name: t.professionalName,
            status: t.status,
            count: t._count._all,
            valueCents: t._sum.priceCents || 0,
          })),
          unpaid,
          limits: { bookings: 200, ledger: 200, clients: 100, unpaid: 100 },
        };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }
  @Post('cash/receipts')
  async receipt(
    @Req() req: AuthenticatedRequest,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: ReceiptDto,
  ) {
    return this.write(id, req.user.id, async (tx) => {
      const existing = await tx.cashEntry.findUnique({
        where: { id: dto.id },
        select: cashSelect,
      });
      if (existing) {
        if (
          existing.bookingId === dto.bookingId &&
          existing.kind === 'RECEIPT' &&
          existing.method === dto.method &&
          (await tx.cashEntry.count({ where: { id: dto.id, workspaceId: id } }))
        )
          return existing;
        throw new ConflictException('Identificador já utilizado.');
      }
      const b = await tx.tenantBooking.findFirst({
        where: { id: dto.bookingId, workspaceId: id, status: 'CONCLUIDO' },
        select: {
          id: true,
          priceCents: true,
          serviceName: true,
          cashEntry: { select: { id: true } },
        },
      });
      if (!b)
        throw new NotFoundException('Atendimento concluído não encontrado.');
      if (b.cashEntry)
        throw new ConflictException('Recebimento já registrado.');
      return tx.cashEntry.create({
        data: {
          id: dto.id,
          workspaceId: id,
          actorId: req.user.id,
          bookingId: b.id,
          kind: 'RECEIPT',
          amountCents: b.priceCents,
          description: b.serviceName,
          method: dto.method,
        },
        select: cashSelect,
      });
    });
  }
  @Post('cash/expenses')
  async expense(
    @Req() req: AuthenticatedRequest,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: ExpenseDto,
  ) {
    return this.write(id, req.user.id, async (tx) => {
      const description = dto.description.trim();
      if (description.length < 2) throw new BadRequestException();
      const existing = await tx.cashEntry.findUnique({
        where: { id: dto.id },
        select: cashSelect,
      });
      if (existing) {
        if (
          existing.kind === 'EXPENSE' &&
          existing.amountCents === -dto.amountCents &&
          existing.description === description &&
          (await tx.cashEntry.count({ where: { id: dto.id, workspaceId: id } }))
        )
          return existing;
        throw new ConflictException('Identificador já utilizado.');
      }
      return tx.cashEntry.create({
        data: {
          id: dto.id,
          workspaceId: id,
          actorId: req.user.id,
          kind: 'EXPENSE',
          amountCents: -dto.amountCents,
          description,
        },
        select: cashSelect,
      });
    });
  }
  @Post('cash/:entryId/reverse')
  async reverse(
    @Req() req: AuthenticatedRequest,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Param('entryId', new ParseUUIDPipe()) entryId: string,
    @Body() dto: ReversalDto,
  ) {
    return this.write(id, req.user.id, async (tx) => {
      const entry = await tx.cashEntry.findFirst({
        where: { id: entryId, workspaceId: id, kind: { not: 'REVERSAL' } },
        select: { ...cashSelect, reversal: { select: cashSelect } },
      });
      if (!entry) throw new NotFoundException();
      const reason = dto.reason.trim();
      if (reason.length < 2) throw new BadRequestException();
      if (entry.reversal) {
        if (
          entry.reversal.id === dto.id &&
          entry.reversal.description === reason
        )
          return entry.reversal;
        throw new ConflictException('Lançamento já estornado.');
      }
      if (await tx.cashEntry.count({ where: { id: dto.id } }))
        throw new ConflictException('Identificador já utilizado.');
      return tx.cashEntry.create({
        data: {
          id: dto.id,
          workspaceId: id,
          actorId: req.user.id,
          kind: 'REVERSAL',
          reversalOfId: entry.id,
          amountCents: -entry.amountCents,
          description: reason,
        },
        select: cashSelect,
      });
    });
  }
}
