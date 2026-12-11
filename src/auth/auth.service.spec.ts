import { AuthService } from './auth.service';
import { PrismaService } from '../prisma/prisma.service';
import { JwtService } from '@nestjs/jwt';
import { UnauthorizedException } from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import { OAuth2Client } from 'google-auth-library';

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
          password: expect.not.stringMatching(/^example-password$/) as unknown,
        }) as unknown,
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

  it('preserves password login for accounts with historical mixed-case email', async () => {
    const password = 'example-password';
    findUnique.mockResolvedValue({
      id: 'fixture',
      email: 'Client@example.test',
      name: 'Client',
      role: 'CLIENTE',
      password: await bcrypt.hash(password, 4),
    });
    signAsync.mockResolvedValue('fixture-token');
    await expect(
      service.signin({ email: 'Client@example.test', password }),
    ).resolves.toEqual({ accessToken: 'fixture-token', role: 'CLIENTE' });
    expect(findUnique).toHaveBeenCalledWith({
      where: { email: 'Client@example.test' },
    });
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
      sessionKey: expect.any(String) as unknown,
    });
  });
});

describe('Google sign-in', () => {
  const findUnique = jest.fn();
  const findMany = jest.fn();
  const updateMany = jest.fn();
  const create = jest.fn();
  const signAsync = jest.fn();
  const service = new AuthService(
    {
      user: { findUnique, findMany, updateMany, create },
    } as unknown as PrismaService,
    { signAsync } as unknown as JwtService,
  );
  const payload = {
    sub: 'google-subject',
    email: 'client@gmail.com',
    email_verified: true,
    name: 'Google Client',
  };
  let verify: jest.SpyInstance;

  beforeEach(() => {
    jest.resetAllMocks();
    process.env.GOOGLE_CLIENT_ID = 'fixture-client-id';
    verify = jest
      .spyOn(OAuth2Client.prototype, 'verifyIdToken')
      .mockResolvedValue({
        getPayload: () => payload,
      } as never);
    findMany.mockResolvedValue([]);
    signAsync.mockResolvedValue('google-access-token');
  });
  afterEach(() => {
    verify.mockRestore();
    delete process.env.GOOGLE_CLIENT_ID;
  });

  it('asks for a phone before creating a new account', async () => {
    findUnique.mockResolvedValue(null);
    await expect(service.googleSignIn('fixture-id-token')).resolves.toEqual({
      requiresPhone: true,
    });
    expect(verify).toHaveBeenCalledWith({
      idToken: 'fixture-id-token',
      audience: 'fixture-client-id',
    });
    expect(create).not.toHaveBeenCalled();
    expect(signAsync).not.toHaveBeenCalled();
  });

  it('creates a client with the verified identity and supplied phone', async () => {
    findUnique.mockResolvedValue(null);
    create.mockResolvedValue({
      id: 'google-user',
      name: payload.name,
      email: payload.email,
      phone: '21999999999',
      role: 'CLIENTE',
      password: 'created-password-hash',
      googleSub: payload.sub,
      createdAt: new Date(),
    });
    await expect(
      service.googleSignIn('fixture-id-token', '21999999999'),
    ).resolves.toEqual({ accessToken: 'google-access-token', role: 'CLIENTE' });
    expect(create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        email: payload.email,
        name: payload.name,
        phone: '21999999999',
        googleSub: payload.sub,
        role: 'CLIENTE',
        password: expect.any(String) as unknown,
      }) as unknown,
    });
  });

  it('links an existing verified-email account to its Google subject', async () => {
    const user = {
      id: 'existing-user',
      name: 'Existing Client',
      email: payload.email,
      role: 'CLIENTE',
      password: 'existing-hash',
      googleSub: null,
    };
    findUnique.mockResolvedValueOnce(null);
    findMany.mockResolvedValue([user]);
    updateMany.mockResolvedValue({ count: 1 });
    await expect(service.googleSignIn('fixture-id-token')).resolves.toEqual({
      accessToken: 'google-access-token',
      role: 'CLIENTE',
    });
    expect(findMany).toHaveBeenCalledWith({
      where: { email: { equals: payload.email, mode: 'insensitive' } },
      take: 2,
    });
    expect(updateMany).toHaveBeenCalledWith({
      where: { id: user.id, googleSub: null },
      data: { googleSub: payload.sub },
    });
  });

  it('does not link an existing account through a non-authoritative email', async () => {
    verify.mockResolvedValue({
      getPayload: () => ({ ...payload, email: 'client@example.test' }),
    } as never);
    findUnique.mockResolvedValue(null);
    findMany.mockResolvedValue([{ id: 'existing-user', googleSub: null }]);
    await expect(
      service.googleSignIn('fixture-id-token'),
    ).rejects.toBeInstanceOf(UnauthorizedException);
    expect(updateMany).not.toHaveBeenCalled();
    expect(signAsync).not.toHaveBeenCalled();
  });

  it('fails closed when case-insensitive email matches multiple accounts', async () => {
    findUnique.mockResolvedValue(null);
    findMany.mockResolvedValue([{ id: 'first' }, { id: 'second' }]);
    await expect(
      service.googleSignIn('fixture-id-token'),
    ).rejects.toBeInstanceOf(UnauthorizedException);
    expect(updateMany).not.toHaveBeenCalled();
    expect(signAsync).not.toHaveBeenCalled();
  });

  it('rejects a Google identity without a verified e-mail', async () => {
    verify.mockResolvedValue({
      getPayload: () => ({ ...payload, email_verified: false }),
    } as never);
    await expect(
      service.googleSignIn('fixture-id-token'),
    ).rejects.toMatchObject({
      status: 401,
    });
    expect(findUnique).not.toHaveBeenCalled();
  });
});
