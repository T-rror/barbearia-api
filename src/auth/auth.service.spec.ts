import { AuthService } from './auth.service';
import { PrismaService } from '../prisma/prisma.service';
import { JwtService } from '@nestjs/jwt';
import { UnauthorizedException } from '@nestjs/common';
import * as bcrypt from 'bcrypt';

describe('AuthService', () => {
  const findUnique = jest.fn();
  const signAsync = jest.fn();
  const service = new AuthService(
    { user: { findUnique } } as unknown as PrismaService,
    { signAsync } as unknown as JwtService,
  );
  beforeEach(() => jest.resetAllMocks());

  it('rejects unknown credentials', async () => {
    findUnique.mockResolvedValue(null);
    await expect(service.signin({ email: 'client@example.test', password: 'wrong' })).rejects.toBeInstanceOf(UnauthorizedException);
    expect(signAsync).not.toHaveBeenCalled();
  });

  it('signs a token without the password for valid credentials', async () => {
    const password = 'example-password';
    findUnique.mockResolvedValue({ id: 'fixture', email: 'client@example.test', name: 'Client', role: 'CLIENTE', password: await bcrypt.hash(password, 4) });
    signAsync.mockResolvedValue('fixture-token');
    await expect(service.signin({ email: 'client@example.test', password })).resolves.toEqual({ accessToken: 'fixture-token', role: 'CLIENTE' });
    expect(signAsync).toHaveBeenCalledWith({ id: 'fixture', email: 'client@example.test', name: 'Client', role: 'CLIENTE' });
  });
});
