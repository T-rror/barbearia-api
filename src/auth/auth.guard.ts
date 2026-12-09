import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Request } from 'express';
import { AuthenticatedRequest } from '../common/types/authenticated-request';
import { jwtConstants } from './constants';
import { IS_PUBLIC_KEY } from 'src/common/decorators/public.decorator';
import { Reflector } from '@nestjs/core';
import { PrismaService } from '../prisma/prisma.service';
import { passwordSessionKey } from './password-session';

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private jwtService: JwtService,
    private reflector: Reflector,
    private prisma: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();

    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) {
      return true; // libera rota pública
    }

    const token = this.extractTokenFromHeader(request);

    if (!token) {
      throw new UnauthorizedException();
    }

    try {
      const payload = await this.jwtService.verifyAsync<{
        id: string;
        sessionKey: string;
        email: string;
      }>(token, {
        secret: jwtConstants.secret,
      });

      if (
        typeof payload.id !== 'string' ||
        typeof payload.sessionKey !== 'string'
      )
        throw new UnauthorizedException();
      const user = await this.prisma.user.findUnique({
        where: { id: payload.id },
        select: { password: true, role: true },
      });
      if (!user || payload.sessionKey !== passwordSessionKey(user.password))
        throw new UnauthorizedException();
      request['user'] = { ...payload, role: user.role };
    } catch {
      throw new UnauthorizedException();
    }
    return true;
  }

  private extractTokenFromHeader(request: Request): string | undefined {
    const [type, token] = request.headers['authorization']?.split(' ') ?? [];
    return type === 'Bearer' ? token : undefined;
  }
}
