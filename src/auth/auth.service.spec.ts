import { AuthService } from './auth.service';
import { PrismaService } from '../prisma/prisma.service';
import { JwtService } from '@nestjs/jwt';
import { UnauthorizedException } from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import { passwordSessionKey } from './password-session';

describe('AuthService', () => {
  const findUnique = jest.fn();
  const signAsync = jest.fn();
  const create = jest.fn();
  const service = new AuthService(
    { user: { findUnique, create } } as unknown as PrismaService,
    { signAsync } as unknown as JwtService,
  );
  beforeEach(() => jest.resetAllMocks());

  it('does not accept an elevated role during public signup', async () => {
    findUnique.mockResolvedValue(null);
    create.mockResolvedValue({ id: 'fixture', role: 'CLIENTE' });
    const input = {
      name: 'Client',
      email: 'client@example.test',
      phone: '21999999999',
      password: 'example-password',
      role: 'ADMIN',
    };
    await service.signup(input);
    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          role: 'CLIENTE',
          password: expect.not.stringMatching(/^example-password$/),
        }),
      }),
    );
  });

  it('returns current profile including phone using an explicit safe projection', async () => {
    const profile = {
      id: 'fixture',
      name: 'Client',
      email: 'client@example.test',
      phone: '21999999999',
      role: 'CLIENTE',
    };
    findUnique.mockResolvedValue(profile);
    await expect(service.me('fixture')).resolves.toEqual(profile);
    expect(findUnique).toHaveBeenCalledWith({
      where: { id: 'fixture' },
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
    findUnique.mockResolvedValue(null);
    await expect(service.me('fixture')).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });

  it('rejects unknown credentials', async () => {
    findUnique.mockResolvedValue(null);
    await expect(
      service.signin({ email: 'client@example.test', password: 'wrong' }),
    ).rejects.toBeInstanceOf(UnauthorizedException);
    expect(signAsync).not.toHaveBeenCalled();
  });

  it('signs a token without the password for valid credentials', async () => {
    const password = 'example-password';
    findUnique.mockResolvedValue({
      id: 'fixture',
      email: 'client@example.test',
      name: 'Client',
      role: 'CLIENTE',
      password: await bcrypt.hash(password, 4),
    });
    signAsync.mockResolvedValue('fixture-token');
    await expect(
      service.signin({ email: 'client@example.test', password }),
    ).resolves.toEqual({ accessToken: 'fixture-token', role: 'CLIENTE' });
    expect(signAsync).toHaveBeenCalledWith({
      id: 'fixture',
      email: 'client@example.test',
      name: 'Client',
      role: 'CLIENTE',
      sessionKey: expect.any(String),
    });
  });
});
