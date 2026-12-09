import type { LoginResponse, IdResponse } from './response-contracts';
import { Test } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { AppModule } from '../src/app.module';
import * as request from 'supertest';
import { Server } from 'node:http';
describe('Customer reservation ownership and concurrency', () => {
  let app: INestApplication<Server>;
  let a: string, b: string;
  const date = '2034-02-02',
    time = '09:00';
  beforeAll(async () => {
    const url = new URL(process.env.DATABASE_URL || '');
    if (url.hostname !== 'localhost' || url.pathname !== '/barbearia_dev')
      throw new Error('Expected isolated CI database');
    const mod = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = mod.createNestApplication();
    app.useGlobalPipes(new ValidationPipe());
    await app.init();
    async function client(tag: string) {
      const email = tag + Date.now() + '@example.test',
        password = 'fixture-password';
      await request(app.getHttpServer())
        .post('/auth/signup')
        .send({ name: 'Fixture', email, phone: '21999999999', password })
        .expect(201);
      const res = await request(app.getHttpServer())
        .post('/auth/signin')
        .send({ email, password })
        .expect(201);
      return 'Bearer ' + (res.body as LoginResponse).accessToken;
    }
    a = await client('a');
    b = await client('b');
  });
  afterAll(async () => {
    if (app) await app.close();
  });
  it('denies disabled legacy agenda and rejects tenant context even when legacy is enabled', async () => {
    const http = request(app.getHttpServer()),
      body = { date, time, service: 'corte' };
    const previous = process.env.LEGACY_BOOKING_ENABLED;
    try {
      delete process.env.LEGACY_BOOKING_ENABLED;
      await http.get('/appointment/by-date/' + date).expect(403);
      await http.get('/appointment/check').query({ date, time }).expect(403);
      await http
        .post('/appointment')
        .set('Authorization', a)
        .send(body)
        .expect(403);
      await http.get('/appointment/mine').set('Authorization', a).expect(403);
      process.env.LEGACY_BOOKING_ENABLED = 'true';
      await http
        .get('/appointment/by-date/' + date)
        .query({ workspace: 'other' })
        .expect(403);
      await http
        .post('/appointment')
        .set('Authorization', a)
        .send({ ...body, workspaceId: 'other' })
        .expect(403);
      await http
        .get('/appointment/check')
        .set('x-workspace-id', 'other')
        .query({ date, time })
        .expect(403);
    } finally {
      if (previous === undefined) delete process.env.LEGACY_BOOKING_ENABLED;
      else process.env.LEGACY_BOOKING_ENABLED = previous;
    }
  });
  it('prevents double booking and cross-account mutation', async () => {
    const http = request(app.getHttpServer()),
      body = { date, time, service: 'corte' };
    const responses = await Promise.all([
      http.post('/appointment').set('Authorization', a).send(body),
      http.post('/appointment').set('Authorization', b).send(body),
    ]);
    expect(responses.map((x) => x.status).sort()).toEqual([201, 409]);
    const winner = responses[0].status === 201 ? a : b,
      loser = winner === a ? b : a;
    const mine = await http
      .get('/appointment/mine')
      .set('Authorization', winner)
      .expect(200);
    expect(mine.body).toHaveLength(1);
    const id = (mine.body as IdResponse[])[0].id;
    await http
      .patch('/appointment/mine/' + id + '/cancel')
      .set('Authorization', loser)
      .expect(404);
    await http
      .patch('/appointment/mine/' + id + '/reschedule')
      .set('Authorization', loser)
      .send({ date, time: '10:00' })
      .expect(404);
    await http
      .patch('/appointment/mine/' + id + '/reschedule')
      .set('Authorization', winner)
      .send({ date, time: '10:00' })
      .expect(200);
    await http
      .patch('/appointment/mine/' + id + '/cancel')
      .set('Authorization', winner)
      .expect(200);
    await http
      .post('/appointment')
      .set('Authorization', loser)
      .send(body)
      .expect(201);
  });
});
