import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  ForbiddenException,
  Get,
  Header,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import {
  IsArray,
  ArrayMinSize,
  ArrayMaxSize,
  ArrayUnique,
  IsBoolean,
  IsInt,
  IsString,
  IsUUID,
  Matches,
  Min,
  Max,
  IsIn,
} from 'class-validator';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { Public } from '../common/decorators/public.decorator';
import { AuthenticatedRequest } from '../common/types/authenticated-request';
import {
  bookingAvailable,
  pilotAllowed,
  slotsFor,
  validDate,
  dateTime,
} from './tenant-booking.policy';

class BookingSelection {
  @IsUUID() serviceId: string;
  @IsUUID() professionalId: string;
  @IsString() @Matches(/^\d{4}-\d{2}-\d{2}$/) date: string;
}
class ReserveDto extends BookingSelection {
  @IsString() @Matches(/^([01]\d|2[0-3]):[0-5]\d$/) time: string;
}
class RescheduleDto {
  @IsString() @Matches(/^\d{4}-\d{2}-\d{2}$/) date: string;
  @IsString() @Matches(/^([01]\d|2[0-3]):[0-5]\d$/) time: string;
}
class SettingsDto {
  @IsBoolean() enabled: boolean;
  @IsInt() @Min(0) @Max(1425) open: number;
  @IsInt() @Min(15) @Max(1440) close: number;
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(7)
  @ArrayUnique()
  @IsInt({ each: true })
  @Min(0, { each: true })
  @Max(6, { each: true })
  days: number[];
}
class StatusDto {
  @IsIn(['CANCELADO', 'CONCLUIDO']) status: 'CANCELADO' | 'CONCLUIDO';
}
const publicSelect = {
  id: true,
  slug: true,
  status: true,
  timezone: true,
  bookingEnabled: true,
  bookingOpen: true,
  bookingClose: true,
  bookingDays: true,
  services: {
    where: { active: true },
    select: { id: true, name: true, durationMinutes: true, priceCents: true },
  },
  professionals: { where: { active: true }, select: { id: true, name: true } },
} as const;
@Controller()
export class TenantBookingController {
  constructor(private prisma: PrismaService) {}
  private async selection(
    db: Prisma.TransactionClient,
    slug: string,
    dto: BookingSelection,
  ) {
    const w = await db.workspace.findUnique({
      where: { slug },
      select: publicSelect,
    });
    if (!w || !bookingAvailable(w))
      throw new NotFoundException('Agendamentos indisponíveis');
    const service = w.services.find((s) => s.id === dto.serviceId),
      professional = w.professionals.find((p) => p.id === dto.professionalId);
    if (!service || !professional)
      throw new NotFoundException('Serviço ou profissional indisponível');
    if (!validDate(dto.date))
      throw new BadRequestException('Escolha uma data nos próximos 30 dias.');
    return { w, service, professional };
  }
  private async dayBookings(
    db: Prisma.TransactionClient,
    workspaceId: string,
    professionalId: string,
    date: string,
    exceptId?: string,
  ) {
    return db.tenantBooking.findMany({
      where: {
        workspaceId,
        professionalId,
        ...(exceptId ? { id: { not: exceptId } } : {}),
        status: { not: 'CANCELADO' },
        startAt: { lt: dateTime(date, 1440) },
        endAt: { gt: dateTime(date, 0) },
      },
      select: { startAt: true, endAt: true },
    });
  }
  @Public()
  @Header('Cache-Control', 'no-store')
  @Get('public/barbershops/:slug/availability')
  async availability(
    @Param('slug') slug: string,
    @Query() dto: BookingSelection,
  ) {
    const { w, service, professional } = await this.selection(
      this.prisma,
      slug,
      dto,
    );
    const busy = await this.dayBookings(
      this.prisma,
      w.id,
      professional.id,
      dto.date,
    );
    return {
      date: dto.date,
      slots: slotsFor(w, dto.date, service.durationMinutes, busy),
    };
  }
  @Post('public/barbershops/:slug/bookings')
  async reserve(
    @Param('slug') slug: string,
    @Req() req: AuthenticatedRequest,
    @Body() dto: ReserveDto,
  ) {
    return this.prisma.$transaction(
      async (tx) => {
        // Lock the workspace row before any eligibility/read/write; serializes bookings
        // and settings changes for this workspace, without blocking other tenants.
        await tx.$queryRaw`SELECT id FROM "Workspace" WHERE slug=${slug} FOR UPDATE`;
        const { w, service, professional } = await this.selection(
          tx,
          slug,
          dto,
        );
        const busy = await this.dayBookings(
          tx,
          w.id,
          professional.id,
          dto.date,
        );
        if (
          !slotsFor(w, dto.date, service.durationMinutes, busy).includes(
            dto.time,
          )
        )
          throw new ConflictException('Horário indisponível. Escolha outro.');
        const [h, m] = dto.time.split(':').map(Number),
          startAt = dateTime(dto.date, h * 60 + m),
          endAt = new Date(startAt.getTime() + service.durationMinutes * 60000);
        return tx.tenantBooking.create({
          data: {
            workspaceId: w.id,
            professionalId: professional.id,
            serviceId: service.id,
            userId: req.user.id,
            startAt,
            endAt,
            serviceName: service.name,
            professionalName: professional.name,
            priceCents: service.priceCents,
          },
          select: {
            id: true,
            startAt: true,
            endAt: true,
            serviceName: true,
            professionalName: true,
            priceCents: true,
            status: true,
          },
        });
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted },
    );
  }
  @Header('Cache-Control', 'no-store')
  @Get('bookings/mine')
  async mine(@Req() req: AuthenticatedRequest) {
    return this.prisma.tenantBooking.findMany({
      where: { userId: req.user.id },
      orderBy: { startAt: 'desc' },
      select: {
        id: true,
        serviceId: true,
        professionalId: true,
        startAt: true,
        endAt: true,
        serviceName: true,
        professionalName: true,
        priceCents: true,
        status: true,
        workspace: { select: { name: true, slug: true } },
      },
      take: 100,
    });
  }
  @Patch('bookings/mine/:id/cancel')
  async cancel(
    @Req() req: AuthenticatedRequest,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    const result = await this.prisma.tenantBooking.updateMany({
      where: {
        id,
        userId: req.user.id,
        status: 'PENDENTE',
        startAt: { gt: new Date() },
      },
      data: { status: 'CANCELADO' },
    });
    if (!result.count) throw new NotFoundException('Reserva indisponível');
    return { success: true };
  }
  @Patch('bookings/mine/:id/reschedule')
  async reschedule(
    @Req() req: AuthenticatedRequest,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: RescheduleDto,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const old = await tx.tenantBooking.findFirst({
        where: {
          id,
          userId: req.user.id,
          status: 'PENDENTE',
          startAt: { gt: new Date() },
        },
        select: { workspaceId: true },
      });
      if (!old) throw new NotFoundException();
      await tx.$queryRaw`SELECT id FROM "Workspace" WHERE id=${old.workspaceId}::uuid FOR UPDATE`;
      const b = await tx.tenantBooking.findFirst({
        where: {
          id,
          userId: req.user.id,
          status: 'PENDENTE',
          startAt: { gt: new Date() },
        },
        select: {
          startAt: true,
          endAt: true,
          serviceId: true,
          professionalId: true,
          workspace: { select: { slug: true } },
        },
      });
      if (!b) throw new NotFoundException();
      const { w } = await this.selection(tx, b.workspace.slug, {
        serviceId: b.serviceId,
        professionalId: b.professionalId,
        date: dto.date,
      });
      const duration = (b.endAt.getTime() - b.startAt.getTime()) / 60000;
      const busy = await this.dayBookings(
        tx,
        w.id,
        b.professionalId,
        dto.date,
        id,
      );
      if (!slotsFor(w, dto.date, duration, busy).includes(dto.time))
        throw new ConflictException('Horário indisponível.');
      const [h, m] = dto.time.split(':').map(Number),
        startAt = dateTime(dto.date, h * 60 + m);
      const result = await tx.tenantBooking.updateMany({
        where: {
          id,
          userId: req.user.id,
          status: 'PENDENTE',
          startAt: b.startAt,
        },
        data: {
          startAt,
          endAt: new Date(startAt.getTime() + duration * 60000),
        },
      });
      if (!result.count)
        throw new ConflictException('Reserva alterada. Atualize sua lista.');
      return { success: true };
    });
  }
  @Header('Cache-Control', 'no-store')
  @Get('workspaces/:id/bookings')
  async ownerBookings(
    @Req() req: AuthenticatedRequest,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    const w = await this.prisma.workspace.findFirst({
      where: {
        id,
        status: { not: 'SUSPENDED' },
        memberships: { some: { userId: req.user.id, role: 'OWNER' } },
      },
      select: { slug: true },
    });
    if (!w) throw new NotFoundException();
    return this.prisma.tenantBooking.findMany({
      where: { workspaceId: id },
      orderBy: { startAt: 'desc' },
      take: 100,
      select: {
        id: true,
        startAt: true,
        endAt: true,
        serviceName: true,
        professionalName: true,
        priceCents: true,
        status: true,
        user: { select: { name: true, phone: true } },
      },
    });
  }
  @Patch('workspaces/:id/bookings/:bookingId')
  async ownerStatus(
    @Req() req: AuthenticatedRequest,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Param('bookingId', new ParseUUIDPipe()) bookingId: string,
    @Body() dto: StatusDto,
  ) {
    const r = await this.prisma.tenantBooking.updateMany({
      where: {
        id: bookingId,
        workspaceId: id,
        status: 'PENDENTE',
        ...(dto.status === 'CONCLUIDO' ? { endAt: { lte: new Date() } } : {}),
        workspace: {
          status: { not: 'SUSPENDED' },
          memberships: { some: { userId: req.user.id, role: 'OWNER' } },
        },
      },
      data: { status: dto.status },
    });
    if (!r.count) throw new NotFoundException();
    return { success: true };
  }
  @Patch('workspaces/:id/booking-settings')
  async settings(
    @Req() req: AuthenticatedRequest,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: SettingsDto,
  ) {
    const w = await this.prisma.workspace.findFirst({
      where: {
        id,
        status: { not: 'SUSPENDED' },
        memberships: { some: { userId: req.user.id, role: 'OWNER' } },
      },
      select: { slug: true },
    });
    if (!w) throw new NotFoundException();
    if (dto.enabled && !pilotAllowed(w.slug))
      throw new ForbiddenException('Estabelecimento fora do piloto');
    if (dto.open % 15 || dto.close % 15 || dto.close <= dto.open)
      throw new BadRequestException(
        'Expediente inválido; use intervalos de 15 minutos.',
      );
    const r = await this.prisma.workspace.updateMany({
      where: {
        id,
        status: { not: 'SUSPENDED' },
        memberships: { some: { userId: req.user.id, role: 'OWNER' } },
      },
      data: {
        bookingEnabled: dto.enabled,
        bookingOpen: dto.open,
        bookingClose: dto.close,
        bookingDays: dto.days,
      },
    });
    if (!r.count) throw new NotFoundException();
    return { success: true };
  }
}
