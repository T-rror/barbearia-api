import { Test } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { AuthController } from '../src/auth/auth.controller';
import { AuthService } from '../src/auth/auth.service';
import * as request from 'supertest';
import { Server } from 'node:http';

describe('Auth HTTP contract', () => {
  let app: INestApplication<Server>;
  const signin = jest.fn();
  const googleSignIn = jest.fn();
  beforeAll(async () => {
    const module = await Test.createTestingModule({
      controllers: [AuthController],
      providers: [{ provide: AuthService, useValue: { signin, googleSignIn } }],
    }).compile();
    app = module.createNestApplication();
    app.useGlobalPipes(new ValidationPipe());
    await app.init();
  });
  afterAll(async () => {
    await app.close();
  });
  it('rejects an invalid login body', async () => {
    await request(app.getHttpServer())
      .post('/auth/signin')
      .send({ email: 'invalid', password: '' })
      .expect(400);
    expect(signin).not.toHaveBeenCalled();
  });
  it('rejects a non-string password before bcrypt', async () => {
    await request(app.getHttpServer())
      .post('/auth/signin')
      .send({ email: 'client@example.test', password: 12345678 })
      .expect(400);
  });
  it('returns a successful login response', async () => {
    signin.mockResolvedValue({ accessToken: 'fixture-token', role: 'CLIENTE' });
    await request(app.getHttpServer())
      .post('/auth/signin')
      .send({ email: 'client@example.test', password: 'example-password' })
      .expect(201)
      .expect({ accessToken: 'fixture-token', role: 'CLIENTE' });
  });

  it('rejects a Google login without a credential', async () => {
    await request(app.getHttpServer())
      .post('/auth/google')
      .send({ phone: '21999999999' })
      .expect(400);
    expect(googleSignIn).not.toHaveBeenCalled();
  });

  it('passes the Google credential and optional phone to the service', async () => {
    googleSignIn.mockResolvedValue({ requiresPhone: true });
    await request(app.getHttpServer())
      .post('/auth/google')
      .send({ credential: 'fixture-id-token' })
      .expect(201)
      .expect({ requiresPhone: true });
    expect(googleSignIn).toHaveBeenCalledWith('fixture-id-token', undefined);
  });
});
