import {
  Injectable,
  BadRequestException,
  ConflictException,
  UnauthorizedException,
  ServiceUnavailableException,
} from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import { createHash, randomBytes } from 'crypto';
import { passwordSessionKey } from './password-session';
import { signinDTO, signUpDTO } from './dtos/auth';
import { PrismaService } from 'src/prisma/prisma.service';
import { JwtService } from '@nestjs/jwt';
import { Prisma, Role } from '@prisma/client';
import { OAuth2Client, type TokenPayload } from 'google-auth-library';

@Injectable()
export class AuthService {
  private readonly googleClient = new OAuth2Client();
  constructor(
    private prismaService: PrismaService,
    private jwtService: JwtService,
  ) {}

  async signup(data: signUpDTO) {
    const email = data.email.trim().toLowerCase();
    if (Buffer.byteLength(data.password, 'utf8') > 72)
      throw new BadRequestException('Senha excede 72 bytes');
    const userAlreadyExists = await this.prismaService.user.findUnique({
      where: {
        email,
      },
    });

    if (userAlreadyExists) {
      throw new ConflictException('User already exists');
    }

    const hashedPassword = await bcrypt.hash(data.password, 10);

    const user = await this.prismaService.user
      .create({
        data: {
          name: data.name,
          email,
          phone: data.phone,
          password: hashedPassword,
          role: Role.CLIENTE,
        },

        select: {
          id: true,
          name: true,
          email: true,
          phone: true,
          role: true,
        },
      })
      .catch((error) => {
        if (
          error instanceof Prisma.PrismaClientKnownRequestError &&
          error.code === 'P2002'
        )
          throw new ConflictException('User already exists');
        throw error;
      });

    return {
      id: user.id,
      name: user.name,
      email: user.email,
      phone: user.phone,
      role: user.role,
    };
  }

  async signin(data: signinDTO) {
    const email = data.email.trim();
    const user =
      (await this.prismaService.user.findUnique({ where: { email } })) ??
      (email !== email.toLowerCase()
        ? await this.prismaService.user.findUnique({
            where: { email: email.toLowerCase() },
          })
        : null);

    if (!user) {
      throw new UnauthorizedException('Invalid credentials');
    }

    const passwordMatch = await bcrypt.compare(data.password, user.password);

    if (!passwordMatch) {
      throw new UnauthorizedException('Invalid credentials');
    }

    const accessToken = await this.jwtService.signAsync({
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      sessionKey: passwordSessionKey(user.password),
    });

    return {
      accessToken,
      role: user.role,
    };
  }

  async googleSignIn(credential: string, phone?: string) {
    const clientId = process.env.GOOGLE_CLIENT_ID;
    if (!clientId)
      throw new ServiceUnavailableException('Login Google indisponível.');

    let claims: TokenPayload | undefined;
    try {
      const ticket = await this.googleClient.verifyIdToken({
        idToken: credential,
        audience: clientId,
      });
      claims = ticket.getPayload();
    } catch {
      throw new UnauthorizedException('Credencial Google inválida.');
    }
    if (!claims?.sub || !claims.email || claims.email_verified !== true)
      throw new UnauthorizedException('Conta Google não verificada.');

    const email = claims.email.trim().toLowerCase();
    let user = await this.prismaService.user.findUnique({
      where: { googleSub: claims.sub },
    });
    if (!user) {
      const matches = await this.prismaService.user.findMany({
        where: { email: { equals: email, mode: 'insensitive' } },
        take: 2,
      });
      if (matches.length > 1)
        throw new UnauthorizedException('Não foi possível entrar com Google.');
      user = matches[0] ?? null;
      if (user) {
        // A verified third-party email can change owners after Google verified it.
        if (!email.endsWith('@gmail.com') && !claims.hd)
          throw new UnauthorizedException(
            'Não foi possível entrar com Google.',
          );
        if (user.googleSub && user.googleSub !== claims.sub)
          throw new UnauthorizedException(
            'Não foi possível entrar com Google.',
          );
        if (!user.googleSub) {
          try {
            const linked = await this.prismaService.user.updateMany({
              where: { id: user.id, googleSub: null },
              data: { googleSub: claims.sub },
            });
            if (!linked.count)
              throw new UnauthorizedException(
                'Não foi possível entrar com Google.',
              );
            user.googleSub = claims.sub;
          } catch (error) {
            if (error instanceof UnauthorizedException) throw error;
            throw new UnauthorizedException(
              'Não foi possível entrar com Google.',
            );
          }
        }
      } else {
        if (!phone) return { requiresPhone: true };
        const hashedPassword = await bcrypt.hash(
          randomBytes(48).toString('hex'),
          12,
        );
        try {
          user = await this.prismaService.user.create({
            data: {
              name: claims.name?.trim().slice(0, 120) || email,
              email,
              phone,
              password: hashedPassword,
              googleSub: claims.sub,
              role: Role.CLIENTE,
            },
          });
        } catch (error) {
          if (
            error instanceof Prisma.PrismaClientKnownRequestError &&
            error.code === 'P2002'
          )
            throw new UnauthorizedException(
              'Não foi possível entrar com Google.',
            );
          throw error;
        }
      }
    }

    const accessToken = await this.jwtService.signAsync({
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      sessionKey: passwordSessionKey(user.password),
    });
    return { accessToken, role: user.role };
  }

  async me(id: string) {
    const user = await this.prismaService.user.findUnique({
      where: { id },
      select: {
        id: true,
        name: true,
        email: true,
        phone: true,
        role: true,
        memberships: {
          where: { workspace: { status: { not: 'SUSPENDED' } } },
          select: {
            role: true,
            workspace: { select: { id: true, name: true, slug: true } },
          },
        },
      },
    });
    if (!user) throw new UnauthorizedException();
    return user;
  }

  private validateNewPassword(password: string) {
    if (
      typeof password !== 'string' ||
      password.length < 8 ||
      Buffer.byteLength(password, 'utf8') > 72
    )
      throw new BadRequestException(
        'Use uma senha de 8 caracteres ou mais, até 72 bytes.',
      );
  }
  async changePassword(
    id: string,
    currentPassword: string,
    newPassword: string,
  ) {
    this.validateNewPassword(newPassword);
    const user = await this.prismaService.user.findUnique({
      where: { id },
      select: { password: true },
    });
    if (!user || !(await bcrypt.compare(currentPassword, user.password)))
      throw new UnauthorizedException('Senha atual incorreta');
    const password = await bcrypt.hash(newPassword, 12);
    const result = await this.prismaService.user.updateMany({
      where: { id, password: user.password },
      data: {
        password,
        passwordResetDigest: null,
        passwordResetExpiresAt: null,
      },
    });
    if (!result.count)
      throw new ConflictException('Senha alterada. Entre novamente.');
    return { success: true };
  }
  async requestPasswordReset(email: string) {
    const key = process.env.RESEND_API_KEY,
      from = process.env.PASSWORD_RESET_FROM,
      app = process.env.PASSWORD_RESET_APP_URL;
    if (!key || !from || !app)
      throw new ServiceUnavailableException(
        'Recuperação por e-mail ainda não configurada.',
      );
    let base: URL;
    try {
      base = new URL(app);
      if (
        base.protocol !== 'https:' ||
        base.username ||
        base.password ||
        base.pathname !== '/' ||
        base.search ||
        base.hash
      )
        throw Error();
    } catch {
      throw new ServiceUnavailableException(
        'Recuperação por e-mail indisponível.',
      );
    }
    const generic = { success: true };
    const user = await this.prismaService.user.findUnique({
      where: { email: email.trim().toLowerCase() },
      select: { id: true, email: true },
    });
    if (!user) return generic;
    const token = randomBytes(32).toString('hex'),
      digest = createHash('sha256').update(token).digest('hex'),
      now = new Date();
    const result = await this.prismaService.user.updateMany({
      where: {
        id: user.id,
        OR: [
          { passwordResetRequestedAt: null },
          {
            passwordResetRequestedAt: { lte: new Date(now.getTime() - 120000) },
          },
        ],
      },
      data: {
        passwordResetDigest: digest,
        passwordResetExpiresAt: new Date(now.getTime() + 20 * 60000),
        passwordResetRequestedAt: now,
      },
    });
    if (!result.count) return generic;
    // Token in the URL fragment is not transmitted in HTTP access logs.
    const link = new URL('/redefinir-senha', base);
    link.hash = 'token=' + token;
    try {
      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: 'Bearer ' + key,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from,
          to: [user.email],
          subject: 'Redefina sua senha Studio',
          text:
            'Use este link em até 20 minutos: ' +
            link.toString() +
            '\nSe não solicitou a alteração, ignore esta mensagem.',
        }),
        signal: AbortSignal.timeout(8000),
      });
      if (!res.ok) throw Error('Delivery unavailable');
    } catch {
      await this.prismaService.user.updateMany({
        where: { id: user.id, passwordResetDigest: digest },
        data: { passwordResetDigest: null, passwordResetExpiresAt: null },
      });
      // Do not expose user existence or record e-mail, token or provider response.
      console.warn('Password reset delivery unavailable');
    }
    return generic;
  }
  async resetPassword(token: string, newPassword: string) {
    this.validateNewPassword(newPassword);
    if (typeof token !== 'string' || !/^[a-f0-9]{64}$/.test(token))
      throw new BadRequestException('Link inválido ou expirado.');
    const digest = createHash('sha256').update(token).digest('hex');
    const user = await this.prismaService.user.findUnique({
      where: { passwordResetDigest: digest },
      select: { id: true, password: true, passwordResetExpiresAt: true },
    });
    if (
      !user ||
      !user.passwordResetExpiresAt ||
      user.passwordResetExpiresAt <= new Date()
    )
      throw new BadRequestException('Link inválido ou expirado.');
    const password = await bcrypt.hash(newPassword, 12);
    const result = await this.prismaService.user.updateMany({
      where: {
        id: user.id,
        password: user.password,
        passwordResetDigest: digest,
        passwordResetExpiresAt: { gt: new Date() },
      },
      data: {
        password,
        passwordResetDigest: null,
        passwordResetExpiresAt: null,
      },
    });
    if (!result.count)
      throw new BadRequestException('Link inválido ou expirado.');
    return { success: true };
  }
  async checkEmail(email: string) {
    const user = await this.prismaService.user.findUnique({
      where: { email: email.trim().toLowerCase() },
    });

    return {
      exists: !!user,
    };
  }
}
