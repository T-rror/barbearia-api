import {
  Body,
  Controller,
  Get,
  Post,
  Patch,
  Param,
  ParseUUIDPipe,
  UseGuards,
  NotFoundException,
} from '@nestjs/common';
import {
  IsString,
  IsNotEmpty,
  MaxLength,
  IsInt,
  Min,
  Max,
  IsBoolean,
  IsOptional,
} from 'class-validator';
import { PrismaService } from '../prisma/prisma.service';
import { LegacyBookingGuard } from '../appointment/legacy-booking.guard';
import { RolesGuard } from '../auth/admin.guards';
import { Public } from '../common/decorators/public.decorator';

class CreateServiceDto {
  @IsString() @IsNotEmpty() @MaxLength(120) name: string;
  @IsInt() @Min(0) @Max(10000000) priceCents: number;
  @IsInt() @Min(5) @Max(480) durationMinutes: number;
}
class UpdateServiceDto {
  @IsOptional() @IsString() @IsNotEmpty() @MaxLength(120) name?: string;
  @IsOptional() @IsInt() @Min(0) @Max(10000000) priceCents?: number;
  @IsOptional() @IsInt() @Min(5) @Max(480) durationMinutes?: number;
  @IsOptional() @IsBoolean() active?: boolean;
}
class CreateProfessionalDto {
  @IsString() @IsNotEmpty() @MaxLength(120) name: string;
}
class UpdateProfessionalDto {
  @IsOptional() @IsString() @IsNotEmpty() @MaxLength(120) name?: string;
  @IsOptional() @IsBoolean() active?: boolean;
}
@Controller('catalog')
export class CatalogController {
  constructor(private readonly prisma: PrismaService) {}
  @Public()
  @Get('services')
  services() {
    if (process.env.LEGACY_BOOKING_ENABLED !== 'true') return [];
    return this.prisma.serviceItem.findMany({
      where: { workspaceId: null, active: true },
      orderBy: { name: 'asc' },
      select: { id: true, name: true, priceCents: true, durationMinutes: true },
    });
  }
  @Public()
  @Get('professionals')
  professionals() {
    if (process.env.LEGACY_BOOKING_ENABLED !== 'true') return [];
    return this.prisma.professional.findMany({
      where: { workspaceId: null, active: true },
      orderBy: { name: 'asc' },
      select: { id: true, name: true },
    });
  }
  @UseGuards(LegacyBookingGuard, new RolesGuard(['ADMIN', 'BARBEIRO']))
  @Get('admin/services')
  allServices() {
    return this.prisma.serviceItem.findMany({
      where: { workspaceId: null },
      orderBy: { name: 'asc' },
    });
  }
  @UseGuards(LegacyBookingGuard, new RolesGuard(['ADMIN', 'BARBEIRO']))
  @Get('admin/professionals')
  allProfessionals() {
    return this.prisma.professional.findMany({
      where: { workspaceId: null },
      orderBy: { name: 'asc' },
    });
  }
  @UseGuards(LegacyBookingGuard, new RolesGuard(['ADMIN']))
  @Post('services')
  createService(@Body() dto: CreateServiceDto) {
    return this.prisma.serviceItem.create({
      data: {
        name: dto.name,
        priceCents: dto.priceCents,
        durationMinutes: dto.durationMinutes,
      },
    });
  }
  @UseGuards(LegacyBookingGuard, new RolesGuard(['ADMIN']))
  @Patch('services/:id')
  async updateService(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateServiceDto,
  ) {
    const data = {
      name: dto.name,
      priceCents: dto.priceCents,
      durationMinutes: dto.durationMinutes,
      active: dto.active,
    };
    const r = await this.prisma.serviceItem.updateMany({
      where: { id, workspaceId: null },
      data,
    });
    if (!r.count) throw new NotFoundException();
    return { success: true };
  }
  @UseGuards(LegacyBookingGuard, new RolesGuard(['ADMIN']))
  @Post('professionals')
  createProfessional(@Body() dto: CreateProfessionalDto) {
    return this.prisma.professional.create({ data: { name: dto.name } });
  }
  @UseGuards(LegacyBookingGuard, new RolesGuard(['ADMIN']))
  @Patch('professionals/:id')
  async updateProfessional(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateProfessionalDto,
  ) {
    const r = await this.prisma.professional.updateMany({
      where: { id, workspaceId: null },
      data: { name: dto.name, active: dto.active },
    });
    if (!r.count) throw new NotFoundException();
    return { success: true };
  }
}
