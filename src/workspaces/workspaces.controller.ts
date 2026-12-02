import { BadRequestException, Body, ConflictException, Controller, Get, NotFoundException, Param, ParseUUIDPipe, Patch, Post, Req } from '@nestjs/common';
import { IsString, Length, Matches } from 'class-validator';
import { Prisma, WorkspaceStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { Public } from '../common/decorators/public.decorator';
import { AuthenticatedRequest } from '../common/types/authenticated-request';

class CreateWorkspaceDto {
 @IsString() @Length(2,120) @Matches(/\S/) name:string;
 @IsString() @Length(1,63) slug:string;
}
const reservedSlugs = new Set(["app","www","api","admin","assets","static","cdn","mail","smtp","ftp","status","support","suporte","auth","login","dashboard","painel","root","localhost"]);
function normalizeSlug(value:string) {
 const slug=value.trim().toLowerCase();
 if(slug.length>63 || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) || reservedSlugs.has(slug)) throw new BadRequestException("Endereço inválido ou reservado");
 return slug;
}
const fields={id:true,name:true,slug:true,timezone:true,status:true} as const;
@Controller()
export class WorkspacesController {
 constructor(private readonly prisma:PrismaService){}
 @Post('workspaces')
 async create(@Req() req:AuthenticatedRequest,@Body() dto:CreateWorkspaceDto){
  const slug=normalizeSlug(dto.slug);
  try{
   return await this.prisma.workspace.create({data:{name:dto.name.trim(),slug,memberships:{create:{userId:req.user.id,role:'OWNER'}}},select:fields});
  }catch(e){if(e instanceof Prisma.PrismaClientKnownRequestError&&e.code==='P2002')throw new ConflictException('Este endereço já está em uso');throw e;}
 }
 @Get('workspaces/mine')
 async mine(@Req() req:AuthenticatedRequest){
  return this.prisma.workspace.findMany({where:{memberships:{some:{userId:req.user.id}}},select:fields,orderBy:{name:'asc'}});
 }
 @Patch('workspaces/:id/publish')
 async publish(@Req() req:AuthenticatedRequest,@Param('id',new ParseUUIDPipe()) id:string){
  const r=await this.prisma.workspace.updateMany({where:{id,status:{not:WorkspaceStatus.SUSPENDED},memberships:{some:{userId:req.user.id,role:'OWNER'}}},data:{status:WorkspaceStatus.PUBLISHED}});
  if(!r.count)throw new NotFoundException();
  return {success:true};
 }
 @Public() @Get('public/barbershops/:slug')
 async profile(@Param('slug') slug:string){
  const item=await this.prisma.workspace.findFirst({where:{slug,status:WorkspaceStatus.PUBLISHED},select:{name:true,slug:true,timezone:true}});
  if(!item)throw new NotFoundException();
  return {...item,bookingEnabled:false};
 }
}
