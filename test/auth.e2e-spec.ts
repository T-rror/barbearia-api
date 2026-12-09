import { Test } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { AuthController } from '../src/auth/auth.controller';
import { AuthService } from '../src/auth/auth.service';
import * as request from 'supertest';
import { Server } from 'node:http';

describe('Auth HTTP contract', () => {
  let app: INestApplication<Server>;
  const signin = jest.fn();
  beforeAll(async () => {
    const module = await Test.createTestingModule({
      controllers: [AuthController],
      providers: [{ provide: AuthService, useValue: { signin } }],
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
});
