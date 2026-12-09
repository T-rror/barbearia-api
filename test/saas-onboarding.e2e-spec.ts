import type {
  LoginResponse,
  WorkspaceResponse,
  BrandResponse,
  IdResponse,
  CatalogResponse,
} from './response-contracts';
import { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';
import * as request from 'supertest';
import { Server } from 'node:http';
import { randomUUID } from 'node:crypto';

describe('SaaS onboarding and public link', () => {
  let app: INestApplication<Server>;
  let a: string, b: string;
  const slug = 'ci-barber-' + Date.now();
  beforeAll(async () => {
    const url = new URL(process.env.DATABASE_URL || '');
    if (url.hostname !== 'localhost' || url.pathname !== '/barbearia_dev')
      throw new Error('Expected isolated CI database');
    const mod = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = mod.createNestApplication<NestExpressApplication>();
    (app as NestExpressApplication).useBodyParser('json', { limit: '1mb' });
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
      expect((res.body as LoginResponse).role).toBe('CLIENTE');
      return 'Bearer ' + (res.body as LoginResponse).accessToken;
    }
    a = await client('saasa');
    b = await client('saasb');
  });
  afterAll(async () => {
    if (app) await app.close();
  });
  it('creates private tenant, verifies ownership and publishes only safe fields', async () => {
    const http = request(app.getHttpServer());
    await http
      .post('/workspaces')
      .send({ name: 'CI Barber', slug })
      .expect(401);
    const created = await http
      .post('/workspaces')
      .set('Authorization', a)
      .send({ name: 'CI Barber', slug, role: 'ADMIN' })
      .expect(201);
    const id = (created.body as WorkspaceResponse).id;
    expect((created.body as WorkspaceResponse).slug).toBe(slug);
    expect(
      (
        (await http.get('/auth/me').set('Authorization', a).expect(200))
          .body as LoginResponse
      ).role,
    ).toBe('CLIENTE');
    await http.get('/public/barbershops/' + slug).expect(404);
    await http
      .post('/workspaces')
      .set('Authorization', b)
      .send({ name: 'Other', slug })
      .expect(409);
    const mine = await http
      .get('/workspaces/mine')
      .set('Authorization', b)
      .expect(200);
    expect(mine.body).toEqual([]);
    await http
      .patch('/workspaces/' + id + '/publish')
      .set('Authorization', b)
      .expect(404);
    await http
      .patch('/workspaces/' + id + '/publish')
      .set('Authorization', a)
      .expect(200);
    const pub = await http.get('/public/barbershops/' + slug).expect(200);
    expect(pub.body).toEqual({
      name: 'CI Barber',
      slug,
      timezone: 'America/Sao_Paulo',
      bookingEnabled: false,
    });
    await http.get('/appointment').set('Authorization', a).expect(403);
  });
  it('persists uploaded cover/logo only for owner and never exposes drafts or inherited photos', async () => {
    const http = request(app.getHttpServer()),
      address = 'brand-' + Date.now();
    const w = (
      await http
        .post('/workspaces')
        .set('Authorization', a)
        .send({ name: 'Brand fixture', slug: address })
        .expect(201)
    ).body as WorkspaceResponse;
    const img =
      'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j2xkAAAAASUVORK5CYII=';
    const brand = {
      id: 'urban',
      name: 'Brand fixture',
      tag: 'Personalizado',
      accent: '#F3A45B',
      photo: img,
      logo: img,
      font: 'sans-serif',
      layout: 'compact',
    };
    await http
      .patch('/workspaces/' + w.id + '/brand')
      .set('Authorization', b)
      .send(brand)
      .expect(404);
    for (const photo of [
      '/imagens/hero-full.png',
      '/imagens/logo.png',
      '/imagens/corte1.jpg',
      'https://example.test/photo.png',
      'data:image/svg+xml;base64,PHN2Zz4=',
      'data:image/png;base64,AAAA',
      'a'.repeat(220001),
    ])
      await http
        .patch('/workspaces/' + w.id + '/brand')
        .set('Authorization', a)
        .send({ ...brand, photo })
        .expect(400);
    await http
      .patch('/workspaces/' + w.id + '/brand')
      .set('Authorization', a)
      .send({ ...brand, logo: '/imagens/logo.png' })
      .expect(400);
    await http
      .patch('/workspaces/' + w.id + '/brand')
      .set('Authorization', a)
      .send(brand)
      .expect(200);
    await http.get('/public/barbershops/' + address).expect(404);
    await http
      .patch('/workspaces/' + w.id + '/publish')
      .set('Authorization', a)
      .expect(200);
    const pub = await http.get('/public/barbershops/' + address).expect(200);
    expect((pub.body as BrandResponse).brand).toEqual(brand);
    await http
      .patch('/workspaces/' + w.id + '/brand')
      .set('Authorization', a)
      .send({ ...brand, gallery: ['/imagens/corte1.jpg'] })
      .expect(400);
    await http
      .patch('/workspaces/' + w.id + '/brand')
      .set('Authorization', b)
      .send({ ...brand, gallery: [img] })
      .expect(404);
    await http
      .patch('/workspaces/' + w.id + '/brand')
      .set('Authorization', a)
      .send({ ...brand, gallery: [img] })
      .expect(200);
    expect(
      (
        (await http.get('/public/barbershops/' + address).expect(200))
          .body as BrandResponse
      ).brand.gallery,
    ).toEqual([img]);
    await http
      .patch('/workspaces/' + w.id + '/brand')
      .set('Authorization', a)
      .send({ ...brand, gallery: [] })
      .expect(200);
    expect(
      (
        (await http.get('/public/barbershops/' + address).expect(200))
          .body as BrandResponse
      ).brand.gallery,
    ).toBeUndefined();
    const service = (
      await http
        .post('/workspaces/' + w.id + '/catalog/services')
        .set('Authorization', a)
        .send({ name: 'Corte teste', priceCents: 3000, durationMinutes: 30 })
        .expect(201)
    ).body as IdResponse;
    const servicePath =
      '/workspaces/' + w.id + '/catalog/services/' + service.id;
    await http
      .patch(servicePath)
      .set('Authorization', a)
      .send({ name: 'Corte editado', priceCents: 3500, durationMinutes: 35 })
      .expect(200);
    await http.delete(servicePath).set('Authorization', b).expect(404);
    await http.delete(servicePath).set('Authorization', a).expect(200);
    expect(
      (
        (
          await http
            .get('/workspaces/' + w.id + '/catalog')
            .set('Authorization', a)
            .expect(200)
        ).body as CatalogResponse
      ).services,
    ).toEqual([]);
    expect(
      (
        (await http.get('/public/barbershops/' + address).expect(200))
          .body as CatalogResponse
      ).services || [],
    ).toEqual([]);
    await http
      .patch(servicePath)
      .set('Authorization', a)
      .send({ active: true })
      .expect(404);

    await http
      .patch('/workspaces/' + w.id + '/brand')
      .set('Authorization', a)
      .send({ ...brand, photo: '', logo: '' })
      .expect(200);
    const removed = await http
      .get('/public/barbershops/' + address)
      .expect(200);
    expect((removed.body as BrandResponse).brand.photo).toBe('');
    expect((removed.body as BrandResponse).brand.logo).toBeUndefined();
    await app.get(PrismaService).workspace.update({
      where: { id: w.id },
      data: { brand: { ...brand, photo: '/imagens/corte1.jpg', logo: '' } },
    });
    const legacy = await http.get('/public/barbershops/' + address).expect(200);
    expect((legacy.body as BrandResponse).brand.photo).toBe('');
  });
  it('search exposes only published profiles, never draft/suspended or private data', async () => {
    const http = request(app.getHttpServer()),
      prefix = 'search-' + Date.now();
    const make = async (suffix: string, auth: string) => {
      const r = await http
        .post('/workspaces')
        .set('Authorization', auth)
        .send({ name: prefix + ' ' + suffix, slug: prefix + '-' + suffix })
        .expect(201);
      return r.body as WorkspaceResponse;
    };
    const visible = await make('visible', a),
      draft = await make('draft', b),
      suspended = await make('suspended', b);
    await http
      .patch('/workspaces/' + visible.id + '/publish')
      .set('Authorization', a)
      .expect(200);
    await http
      .patch('/workspaces/' + suspended.id + '/publish')
      .set('Authorization', b)
      .expect(200);
    // Fixture-only status change in isolated CI DB; no public lifecycle API yet.
    await app.get(PrismaService).workspace.update({
      where: { id: suspended.id },
      data: { status: 'SUSPENDED' },
    });
    const res = await http
      .get('/public/barbershops')
      .query({ q: prefix.toUpperCase() })
      .expect(200);
    expect(res.body).toEqual([
      { name: visible.name, slug: visible.slug, bookingEnabled: false },
    ]);
    expect(res.headers['cache-control']).toBe('no-store');
    await http.get('/public/barbershops/' + draft.slug).expect(404);
    const hidden = await http
      .get('/public/barbershops/' + suspended.slug)
      .expect(404);
    expect(hidden.headers['cache-control']).toBe('no-store');
    await http
      .patch('/workspaces/' + suspended.id + '/publish')
      .set('Authorization', b)
      .expect(404);
    await http
      .patch('/workspaces/' + suspended.id)
      .set('Authorization', b)
      .send({ slug: 'replacement-address' })
      .expect(404);
    // Beta slug policy: suspension hides the profile but keeps its address reserved.
    await http
      .post('/workspaces')
      .set('Authorization', a)
      .send({ name: 'Replacement', slug: suspended.slug })
      .expect(409);
    for (const q of ['', 'a', '%_', 'x'.repeat(81)])
      await http.get('/public/barbershops').query({ q }).expect(400);
    await http.get('/public/barbershops').expect(400);
  });
  it('keeps API and PostgreSQL slug bounds aligned (3–63)', async () => {
    const http = request(app.getHttpServer());
    for (const address of ['a', 'ab', 'x'.repeat(64)]) {
      await http
        .post('/workspaces')
        .set('Authorization', a)
        .send({ name: 'Invalid length', slug: address })
        .expect(400);
    }
    const shortAddress = randomUUID().slice(0, 3);
    const shortest = await http
      .post('/workspaces')
      .set('Authorization', a)
      .send({ name: 'Minimum length', slug: shortAddress.toUpperCase() })
      .expect(201);
    expect((shortest.body as WorkspaceResponse).slug).toBe(shortAddress);
    const prefix = 'bounds-' + Date.now();
    for (const length of [60, 61, 63]) {
      const address = prefix.padEnd(length, 'a');
      const res = await http
        .post('/workspaces')
        .set('Authorization', a)
        .send({
          name: 'Valid length',
          slug:
            length === 63
              ? '  ' + address.toUpperCase() + '  '
              : address.toUpperCase(),
        })
        .expect(201);
      expect((res.body as WorkspaceResponse).slug).toBe(address);
    }
    const normalized = await http
      .post('/workspaces')
      .set('Authorization', a)
      .send({
        name: 'Normalized address',
        slug: '  ' + prefix.toUpperCase() + '  ',
      })
      .expect(201);
    expect((normalized.body as WorkspaceResponse).slug).toBe(prefix);
  });
  it('rejects reserved and malformed addresses and serializes normalized slug creation', async () => {
    const http = request(app.getHttpServer());
    for (const address of [
      'app',
      'WWW',
      'api',
      'admin',
      'a.b',
      'a--b',
      'x'.repeat(64),
    ])
      await http
        .post('/workspaces')
        .set('Authorization', a)
        .send({ name: 'Reserved fixture', slug: address })
        .expect(400);
    const address = 'ci-race-' + Date.now();
    const responses = await Promise.all([
      http
        .post('/workspaces')
        .set('Authorization', a)
        .send({ name: 'Race A', slug: address.toUpperCase() }),
      http
        .post('/workspaces')
        .set('Authorization', b)
        .send({ name: 'Race B', slug: address }),
    ]);
    expect(responses.map((x) => x.status).sort()).toEqual([201, 409]);
    const winner = responses.find((x) => x.status === 201)!;
    expect((winner.body as WorkspaceResponse).slug).toBe(address);
    await http.get('/public/barbershops/' + address).expect(404);
  });
});
