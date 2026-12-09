import type { LoginResponse } from './response-contracts';
import { Test } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';
import * as request from 'supertest';
import { Server } from 'node:http';
import { randomUUID } from 'crypto';
describe('password recovery and revocation', () => {
  let app: INestApplication<Server>;
  const original = {
    key: process.env.RESEND_API_KEY,
    from: process.env.PASSWORD_RESET_FROM,
    url: process.env.PASSWORD_RESET_APP_URL,
  };
  beforeAll(async () => {
    const db = new URL(process.env.DATABASE_URL || '');
    if (db.hostname !== 'localhost' || db.pathname !== '/barbearia_dev')
      throw Error('isolated CI only');
    process.env.RESEND_API_KEY = 'fixture-only';
    process.env.PASSWORD_RESET_FROM = 'qa@example.test';
    process.env.PASSWORD_RESET_APP_URL = 'https://studio.example.test';
    const mod = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = mod.createNestApplication();
    app.useGlobalPipes(new ValidationPipe());
    await app.init();
  });
  afterAll(async () => {
    for (const [name, value] of [
      ['RESEND_API_KEY', original.key],
      ['PASSWORD_RESET_FROM', original.from],
      ['PASSWORD_RESET_APP_URL', original.url],
    ] as [string, string | undefined][]) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
    if (app) await app.close();
  });
  it('changes password, revokes tokens, delivers generic recovery, rejects reuse and expired tokens', async () => {
    const email = 'password-' + randomUUID() + '@example.test',
      old = 'fixture-initial-password',
      next = 'fixture-changed-password',
      final = 'fixture-recovered-password',
      http = request(app.getHttpServer());
    await http
      .post('/auth/signup')
      .send({ email, name: 'Fixture', phone: '21999999999', password: old })
      .expect(201);
    const signin = async (password: string) =>
      (
        (await http.post('/auth/signin').send({ email, password }).expect(201))
          .body as LoginResponse
      ).accessToken;
    const first = await signin(old);
    await http
      .post('/auth/change-password')
      .send({ currentPassword: old, newPassword: next })
      .expect(401);
    await http
      .post('/auth/change-password')
      .set('Authorization', 'Bearer ' + first)
      .send({ currentPassword: 'wrong', newPassword: next })
      .expect(401);
    await http
      .post('/auth/change-password')
      .set('Authorization', 'Bearer ' + first)
      .send({ currentPassword: old, newPassword: next })
      .expect(201);
    await http
      .get('/auth/me')
      .set('Authorization', 'Bearer ' + first)
      .expect(401);
    await http.post('/auth/signin').send({ email, password: old }).expect(401);
    const second = await signin(next);
    let token = '';
    const delivery = jest
      .spyOn(globalThis, 'fetch')
      .mockImplementation((_url, options) => {
        if (typeof options?.body !== 'string')
          throw Error('Missing email fixture body');
        const data = JSON.parse(options.body) as { to: string[]; text: string };
        expect(data.to).toEqual([email]);
        token = /token=([a-f0-9]{64})/.exec(data.text)?.[1] || '';
        return Promise.resolve(new Response('{}', { status: 200 }));
      });
    try {
      await http
        .post('/auth/forgot-password')
        .send({ email: 'unknown@example.test' })
        .expect(201)
        .expect({ success: true });
      expect(delivery).not.toHaveBeenCalled();
      await http
        .post('/auth/forgot-password')
        .send({ email })
        .expect(201)
        .expect({ success: true });
      expect(delivery).toHaveBeenCalledTimes(1);
      expect(token).toMatch(/^[a-f0-9]{64}$/);
      await http.post('/auth/forgot-password').send({ email }).expect(201);
      expect(delivery).toHaveBeenCalledTimes(1);
      const db = app.get(PrismaService);
      const row = await db.user.findUniqueOrThrow({ where: { email } });
      expect(row.passwordResetDigest).not.toBe(token);
      await http
        .post('/auth/reset-password')
        .send({ token: 'a'.repeat(64), newPassword: final })
        .expect(400);
      await http
        .post('/auth/reset-password')
        .send({ token, newPassword: final })
        .expect(201);
      await http
        .post('/auth/reset-password')
        .send({ token, newPassword: next })
        .expect(400);
      await http
        .get('/auth/me')
        .set('Authorization', 'Bearer ' + second)
        .expect(401);
      await signin(final);
      await db.user.update({
        where: { email },
        data: { passwordResetRequestedAt: new Date(0) },
      });
      await http.post('/auth/forgot-password').send({ email }).expect(201);
      await db.user.update({
        where: { email },
        data: { passwordResetExpiresAt: new Date(0) },
      });
      await http
        .post('/auth/reset-password')
        .send({ token, newPassword: next })
        .expect(400);
      await signin(final);
    } finally {
      delivery.mockRestore();
    }
  });
});
