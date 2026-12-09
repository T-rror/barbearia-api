import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Delete,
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
  IsString,
  Length,
  Matches,
  IsInt,
  Min,
  Max,
  IsBoolean,
  IsIn,
  MaxLength,
  IsOptional,
  IsArray,
  ArrayMaxSize,
  ValidateIf,
} from 'class-validator';
import { Prisma, WorkspaceStatus } from '@prisma/client';
import { Transform, TransformFnParams } from 'class-transformer';
import { PrismaService } from '../prisma/prisma.service';
import { Public } from '../common/decorators/public.decorator';
import { AuthenticatedRequest } from '../common/types/authenticated-request';

import {
  COVER_LIMIT,
  LOGO_LIMIT,
  requireBrandImage,
  publicBrand,
  existingPilotAsset,
  readGallery,
  requireGallery,
  GALLERY_MAX,
  GALLERY_LIMIT,
} from './brand-image';

class CreateWorkspaceDto {
  @IsString() @Length(2, 120) @Matches(/\S/) name: string;
  @Transform(({ value }: TransformFnParams): unknown =>
    typeof value === 'string' ? value.trim().toLowerCase() : (value as unknown),
  )
  @IsString()
  @Length(3, 63)
  slug: string;
}
class WorkspaceServiceDto {
  @IsString() @Matches(/\S/) @Length(1, 120) name: string;
  @IsInt() @Min(0) @Max(10000000) priceCents: number;
  @IsInt() @Min(5) @Max(480) durationMinutes: number;
}
class WorkspaceServiceUpdateDto {
  @ValidateIf((_o, v) => v !== undefined)
  @IsString()
  @Matches(/\S/)
  @Length(1, 120)
  name?: string;
  @ValidateIf((_o, v) => v !== undefined)
  @IsInt()
  @Min(0)
  @Max(10000000)
  priceCents?: number;
  @ValidateIf((_o, v) => v !== undefined)
  @IsInt()
  @Min(5)
  @Max(480)
  durationMinutes?: number;
  @ValidateIf((_o, v) => v !== undefined) @IsBoolean() active?: boolean;
}
class WorkspaceProfessionalDto {
  @IsString() @Matches(/\S/) @Length(1, 120) name: string;
}
class WorkspaceActiveDto {
  @IsBoolean() active: boolean;
}
class WorkspaceBrandDto {
  @IsIn(['urban', 'classic', 'studio']) id: string;
  @IsString() @Matches(/\S/) @Length(2, 50) name: string;
  @IsString() @MaxLength(90) tag: string;
  @Matches(/^#[0-9a-fA-F]{6}$/) accent: string;
  @IsString() @MaxLength(COVER_LIMIT) photo: string;
  @IsOptional() @IsString() @MaxLength(LOGO_LIMIT) logo?: string;
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(GALLERY_MAX)
  @IsString({ each: true })
  @MaxLength(GALLERY_LIMIT, { each: true })
  gallery?: string[];
  @IsIn(['sans-serif', 'Georgia, serif']) font: string;
  @IsIn(['compact', 'editorial', 'rounded']) layout: string;
}
const reservedSlugs = new Set([
  'app',
  'www',
  'api',
  'admin',
  'assets',
  'static',
  'cdn',
  'mail',
  'smtp',
  'ftp',
  'status',
  'support',
  'suporte',
  'auth',
  'login',
  'dashboard',
  'painel',
  'root',
  'localhost',
]);
function normalizeSlug(value: string) {
  const slug = value.trim().toLowerCase();
  if (
    slug.length < 3 ||
    slug.length > 63 ||
    !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) ||
    reservedSlugs.has(slug)
  )
    throw new BadRequestException('Endereço inválido ou reservado');
  return slug;
}
import { bookingAvailable } from './tenant-booking.policy';
const fields = {
  id: true,
  name: true,
  slug: true,
  timezone: true,
  status: true,
} as const;
@Controller()
export class WorkspacesController {
  constructor(private readonly prisma: PrismaService) {}
  @Post('workspaces')
  async create(
    @Req() req: AuthenticatedRequest,
    @Body() dto: CreateWorkspaceDto,
  ) {
    const slug = normalizeSlug(dto.slug);
    try {
      return await this.prisma.workspace.create({
        data: {
          name: dto.name.trim(),
          slug,
          memberships: { create: { userId: req.user.id, role: 'OWNER' } },
        },
        select: fields,
      });
    } catch (e) {
      if (
        e instanceof Prisma.PrismaClientKnownRequestError &&
        e.code === 'P2002'
      )
        throw new ConflictException('Este endereço já está em uso');
      throw e;
    }
  }
  @Get('workspaces/mine')
  async mine(@Req() req: AuthenticatedRequest) {
    return this.prisma.workspace.findMany({
      where: { memberships: { some: { userId: req.user.id } } },
      select: {
        ...fields,
        brand: true,
        bookingEnabled: true,
        bookingOpen: true,
        bookingClose: true,
        bookingDays: true,
      },
      orderBy: { name: 'asc' },
    });
  }
  @Patch('workspaces/:id/publish')
  async publish(
    @Req() req: AuthenticatedRequest,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    const r = await this.prisma.workspace.updateMany({
      where: {
        id,
        status: { not: WorkspaceStatus.SUSPENDED },
        memberships: { some: { userId: req.user.id, role: 'OWNER' } },
      },
      data: { status: WorkspaceStatus.PUBLISHED },
    });
    if (!r.count) throw new NotFoundException();
    return { success: true };
  }
  private owner(id: string, userId: string): Prisma.WorkspaceWhereInput {
    return {
      id,
      status: { not: WorkspaceStatus.SUSPENDED },
      memberships: { some: { userId, role: 'OWNER' } },
    };
  }
  private async requireOwner(id: string, userId: string) {
    if (
      !(await this.prisma.workspace.findFirst({
        where: this.owner(id, userId),
        select: { id: true },
      }))
    )
      throw new NotFoundException();
  }
  @Get('workspaces/:id/catalog')
  async catalog(
    @Req() req: AuthenticatedRequest,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    const item = await this.prisma.workspace.findFirst({
      where: this.owner(id, req.user.id),
      select: {
        services: {
          where: { deletedAt: null },
          orderBy: { name: 'asc' },
          select: {
            id: true,
            name: true,
            priceCents: true,
            durationMinutes: true,
            active: true,
          },
        },
        professionals: {
          orderBy: { name: 'asc' },
          select: { id: true, name: true, active: true },
        },
      },
    });
    if (!item) throw new NotFoundException();
    return item;
  }
  @Post('workspaces/:id/catalog/services')
  async addService(
    @Req() req: AuthenticatedRequest,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: WorkspaceServiceDto,
  ) {
    await this.requireOwner(id, req.user.id);
    return this.prisma.serviceItem.create({
      data: {
        workspaceId: id,
        name: dto.name.trim(),
        priceCents: dto.priceCents,
        durationMinutes: dto.durationMinutes,
      },
      select: {
        id: true,
        name: true,
        priceCents: true,
        durationMinutes: true,
        active: true,
      },
    });
  }
  @Post('workspaces/:id/catalog/professionals')
  async addProfessional(
    @Req() req: AuthenticatedRequest,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: WorkspaceProfessionalDto,
  ) {
    await this.requireOwner(id, req.user.id);
    return this.prisma.professional.create({
      data: { workspaceId: id, name: dto.name.trim() },
      select: { id: true, name: true, active: true },
    });
  }
  @Patch('workspaces/:id/catalog/services/:itemId')
  async setServiceActive(
    @Req() req: AuthenticatedRequest,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Param('itemId', new ParseUUIDPipe()) itemId: string,
    @Body() dto: WorkspaceServiceUpdateDto,
  ) {
    if (Object.values(dto).every((v) => v === undefined))
      throw new BadRequestException('Informe uma alteração.');
    const r = await this.prisma.serviceItem.updateMany({
      where: {
        id: itemId,
        workspaceId: id,
        deletedAt: null,
        workspace: { is: this.owner(id, req.user.id) },
      },
      data: {
        name: dto.name?.trim(),
        priceCents: dto.priceCents,
        durationMinutes: dto.durationMinutes,
        active: dto.active,
      },
    });
    if (!r.count) throw new NotFoundException();
    return { success: true };
  }
  @Delete('workspaces/:id/catalog/services/:itemId')
  async deleteService(
    @Req() req: AuthenticatedRequest,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Param('itemId', new ParseUUIDPipe()) itemId: string,
  ) {
    const where = {
      id: itemId,
      workspaceId: id,
      deletedAt: null,
      workspace: { is: this.owner(id, req.user.id) },
    };
    // Retain historical booking references, but remove the service from the active and inactive catalog.
    const r = await this.prisma.serviceItem.updateMany({
      where,
      data: { active: false, deletedAt: new Date() },
    });
    if (!r.count) throw new NotFoundException();
    return { success: true };
  }
  @Patch('workspaces/:id/catalog/professionals/:itemId')
  async setProfessionalActive(
    @Req() req: AuthenticatedRequest,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Param('itemId', new ParseUUIDPipe()) itemId: string,
    @Body() dto: WorkspaceActiveDto,
  ) {
    const r = await this.prisma.professional.updateMany({
      where: {
        id: itemId,
        workspaceId: id,
        workspace: { is: this.owner(id, req.user.id) },
      },
      data: { active: dto.active },
    });
    if (!r.count) throw new NotFoundException();
    return { success: true };
  }
  @Patch('workspaces/:id/brand')
  async updateBrand(
    @Req() req: AuthenticatedRequest,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: WorkspaceBrandDto,
  ) {
    const current = await this.prisma.workspace.findFirst({
      where: this.owner(id, req.user.id),
      select: { brand: true },
    });
    if (!current) throw new NotFoundException();
    const previousGallery = (current.brand as Record<string, unknown> | null)
      ?.gallery;
    const gallery =
      dto.gallery === undefined
        ? readGallery(id, previousGallery)
        : requireGallery(id, dto.gallery, previousGallery);
    const brand = {
      ...(gallery.length ? { gallery } : {}),
      id: dto.id,
      name: dto.name.trim(),
      tag: dto.tag,
      accent: dto.accent,
      photo: existingPilotAsset(id, 'photo', dto.photo)
        ? dto.photo
        : requireBrandImage(dto.photo, COVER_LIMIT),
      logo: existingPilotAsset(id, 'logo', dto.logo)
        ? dto.logo
        : requireBrandImage(dto.logo ?? '', LOGO_LIMIT),
      font: dto.font,
      layout: dto.layout,
    };
    if (brand.name.length < 2) throw new BadRequestException('Nome inválido');
    const r = await this.prisma.workspace.updateMany({
      where: this.owner(id, req.user.id),
      data: { name: brand.name, brand },
    });
    if (!r.count) throw new NotFoundException();
    return { success: true };
  }
  @Public()
  @Header('Cache-Control', 'no-store')
  @Get('public/barbershops')
  async search(@Query('q') raw: unknown) {
    if (typeof raw !== 'string')
      throw new BadRequestException('Informe o nome ou endereço da barbearia.');
    const q = raw.trim();
    if (q.length < 2 || q.length > 80 || /[%_\\]/.test(q))
      throw new BadRequestException('Pesquisa inválida.');
    const items = await this.prisma.workspace.findMany({
      where: {
        status: WorkspaceStatus.PUBLISHED,
        OR: [
          { name: { contains: q, mode: 'insensitive' } },
          { slug: { contains: q.toLowerCase() } },
        ],
      },
      select: {
        name: true,
        slug: true,
        bookingEnabled: true,
        timezone: true,
        status: true,
        services: { where: { active: true }, select: { id: true }, take: 1 },
        professionals: {
          where: { active: true },
          select: { id: true },
          take: 1,
        },
      },
      orderBy: [{ name: 'asc' }, { slug: 'asc' }],
      take: 20,
    });
    return items.map((item) => ({
      name: item.name,
      slug: item.slug,
      bookingEnabled: bookingAvailable(item),
    }));
  }
  @Public()
  @Header('Cache-Control', 'no-store')
  @Get('public/barbershops/:slug')
  async profile(@Param('slug') slug: string) {
    const item = await this.prisma.workspace.findFirst({
      where: { slug, status: WorkspaceStatus.PUBLISHED },
      select: {
        id: true,
        name: true,
        slug: true,
        timezone: true,
        status: true,
        bookingEnabled: true,
        brand: true,
        services: {
          where: { active: true },
          select: {
            id: true,
            name: true,
            priceCents: true,
            durationMinutes: true,
          },
        },
        professionals: {
          where: { active: true },
          select: { id: true, name: true },
        },
      },
    });
    if (!item) throw new NotFoundException();
    const {
      id,
      brand,
      services,
      professionals,
      name,
      slug: address,
      timezone,
    } = item;
    return {
      name,
      slug: address,
      timezone,
      ...(brand ? { brand: publicBrand(brand, id) } : {}),
      ...(services.length ? { services } : {}),
      ...(professionals.length ? { professionals } : {}),
      bookingEnabled: bookingAvailable(item),
    };
  }
}
