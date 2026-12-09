import {
  Injectable,
  ConflictException,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { PrismaService } from 'src/prisma/prisma.service';
import { Prisma } from '@prisma/client';
import {
  CreateAppointmentAdminDto,
  CreateAppointmentDto,
  RescheduleAppointmentDto,
} from './dtos/appointment';

@Injectable()
export class AppointmentService {
  constructor(private prisma: PrismaService) {}

  private validateFuture(date: string, time: string) {
    if (new Date(date + 'T' + time + ':00-03:00').getTime() <= Date.now())
      throw new BadRequestException('Horário passado');
  }

  private async reserve<T>(action: () => Promise<T>): Promise<T> {
    try {
      return await action();
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      )
        throw new ConflictException('Horário indisponível');
      throw error;
    }
  }

  findMine(userId: string) {
    return this.prisma.appointment.findMany({
      where: { userId },
      orderBy: [{ date: 'desc' }, { time: 'desc' }],
      select: { id: true, date: true, time: true, service: true, status: true },
    });
  }

  async cancelMine(id: string, userId: string) {
    const result = await this.prisma.appointment.updateMany({
      where: { id, userId, status: 'PENDENTE' },
      data: { status: 'CANCELADO', cancelAt: new Date() },
    });
    if (!result.count)
      throw new NotFoundException('Agendamento pendente não encontrado');
    return { success: true };
  }

  async rescheduleMine(
    id: string,
    userId: string,
    dto: RescheduleAppointmentDto,
  ) {
    this.validateFuture(dto.date, dto.time);
    const result = await this.reserve(() =>
      this.prisma.appointment.updateMany({
        where: { id, userId, status: 'PENDENTE' },
        data: { date: new Date(dto.date), time: dto.time },
      }),
    );
    if (!result.count)
      throw new NotFoundException('Agendamento pendente não encontrado');
    return { success: true };
  }

  async findAll() {
    return this.prisma.appointment.findMany({
      orderBy: { date: 'asc' },
      include: {
        user: {
          select: {
            id: true,
            name: true,
            email: true,
            phone: true,
            role: true,
          },
        },
      },
    });
  }

  async findByDate(date: string) {
    return this.prisma.appointment.findMany({
      where: { date: new Date(date), status: { not: 'CANCELADO' } },
      select: { time: true },
      orderBy: { time: 'asc' },
    });
  }

  async create(dto: CreateAppointmentDto, userId: string) {
    this.validateFuture(dto.date, dto.time);
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
    });

    if (!user) {
      throw new NotFoundException('Usuário não encontrado');
    }

    return this.reserve(() =>
      this.prisma.appointment.create({
        data: {
          name: user.name,
          phone: user.phone,
          date: new Date(dto.date),
          time: dto.time,
          service: dto.service,
          userId,
          status: 'PENDENTE', // 👈 padrão
        },
        include: {
          user: {
            select: {
              id: true,
              name: true,
              email: true,
              phone: true,
              role: true,
            },
          },
        },
      }),
    );
  }

  async createByAdmin(dto: CreateAppointmentAdminDto) {
    this.validateFuture(dto.date, dto.time);
    return this.reserve(() =>
      this.prisma.appointment.create({
        data: {
          name: dto.name,
          phone: dto.phone,
          date: new Date(dto.date),
          time: dto.time,
          service: dto.service,
          createdByAdmin: true,
          status: 'PENDENTE', // 👈 padrão
        },
      }),
    );
  }

  async marcarComoConcluido(id: string) {
    return this.prisma.appointment
      .update({
        where: { id, status: 'PENDENTE' },
        data: {
          concludedAt: new Date(),
          status: 'CONCLUIDO',
        },
      })
      .catch((error) => {
        if (
          error instanceof Prisma.PrismaClientKnownRequestError &&
          error.code === 'P2025'
        )
          throw new NotFoundException('Agendamento pendente não encontrado');
        throw error;
      });
  }

  async cancelarAgendamento(id: string) {
    return this.prisma.appointment
      .update({
        where: { id, status: 'PENDENTE' },
        data: {
          cancelAt: new Date(),
          status: 'CANCELADO',
        },
      })
      .catch((error) => {
        if (
          error instanceof Prisma.PrismaClientKnownRequestError &&
          error.code === 'P2025'
        )
          throw new NotFoundException('Agendamento pendente não encontrado');
        throw error;
      });
  }

  async findConcluidos() {
    return this.prisma.appointment.findMany({
      where: { status: 'CONCLUIDO' },
      orderBy: { date: 'desc' },
      include: {
        user: {
          select: {
            id: true,
            name: true,
            email: true,
            phone: true,
            role: true,
          },
        },
      },
    });
  }

  async findCancelados() {
    return this.prisma.appointment.findMany({
      where: { status: 'CANCELADO' },
      orderBy: { date: 'desc' },
      include: {
        user: {
          select: {
            id: true,
            name: true,
            email: true,
            phone: true,
            role: true,
          },
        },
      },
    });
  }
}
