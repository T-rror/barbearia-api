import { Test } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { AppModule } from '../src/app.module';
import request = require('supertest');
describe('Postgres HTTP integration', () => {
  let app: INestApplication;
  const email = 'ci-' + Date.now() + '@example.test';
  const password = 'fixture-password';
  beforeAll(async () => {
    const url = new URL(process.env.DATABASE_URL || '');
    if (url.hostname !== 'localhost' || url.pathname !== '/barbearia_dev') throw new Error('Expected isolated CI database');
    const module = await Test.createTestingModule({imports:[AppModule]}).compile();
    app = module.createNestApplication();
    app.useGlobalPipes(new ValidationPipe());
    await app.init();
  });
  afterAll(async()=>{ if(app) await app.close(); });
  it('persists signup, verifies login and prevents customer admin access', async()=>{
    const http = request(app.getHttpServer());
    const signup = await http.post('/auth/signup').send({name:'CI Fixture',email,phone:'21999999999',password,role:'ADMIN'}).expect(201);
    expect(signup.body.role).toBe('CLIENTE');
    expect(signup.body.password).toBeUndefined();
    const login = await http.post('/auth/signin').send({email,password}).expect(201);
    const auth = 'Bearer '+login.body.accessToken;
    await http.get('/auth/me').set('Authorization',auth).expect(200);
    await http.get('/appointment').set('Authorization',auth).expect(403);
    await http.post('/appointment').set('Authorization',auth).send({date:'2030-01-01',time:'09:00',service:'corte'}).expect(201);
  });
});
