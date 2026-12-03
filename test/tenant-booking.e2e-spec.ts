import { Test } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { AppModule } from '../src/app.module';
import request = require('supertest');

describe('tenant booking pilot',()=>{
 let app:INestApplication; let previous:string|undefined;
 beforeAll(async()=>{const url=new URL(process.env.DATABASE_URL||'');if(url.hostname!=='localhost'||url.pathname!=='/barbearia_dev')throw Error('isolated CI only');previous=process.env.SAAS_BOOKING_PILOT_SLUGS;process.env.SAAS_BOOKING_PILOT_SLUGS='*';const mod=await Test.createTestingModule({imports:[AppModule]}).compile();app=mod.createNestApplication();app.useGlobalPipes(new ValidationPipe());await app.init();});
 afterAll(async()=>{if(previous===undefined)delete process.env.SAAS_BOOKING_PILOT_SLUGS;else process.env.SAAS_BOOKING_PILOT_SLUGS=previous;if(app)await app.close();});
 it('owner membership, real availability, isolation, overlaps, simultaneous tenants and cancellation',async()=>{
 const http=request(app.getHttpServer()), suffix=Date.now();
 async function user(label:string){const email=label+suffix+'@example.test',password='fixture-password';await http.post('/auth/signup').send({name:label,email,phone:'21999999999',password}).expect(201);return 'Bearer '+(await http.post('/auth/signin').send({email,password}).expect(201)).body.accessToken;}
 const a=await user('owner-a'),b=await user('owner-b'),c=await user('customer-a'),d=await user('customer-b');
 async function space(auth:string,label:string){const w=(await http.post('/workspaces').set('Authorization',auth).send({name:label,slug:label+'-'+suffix}).expect(201)).body;
 const s=(await http.post('/workspaces/'+w.id+'/catalog/services').set('Authorization',auth).send({name:'Corte',priceCents:4500,durationMinutes:30}).expect(201)).body;
 const p=(await http.post('/workspaces/'+w.id+'/catalog/professionals').set('Authorization',auth).send({name:'Barber'}).expect(201)).body;
 await http.patch('/workspaces/'+w.id+'/publish').set('Authorization',auth).expect(200);
 await http.patch('/workspaces/'+w.id+'/booking-settings').set('Authorization',auth).send({enabled:true,open:540,close:1080,days:[0,1,2,3,4,5,6]}).expect(200);
 return {...w,s,p};}
 const wa=await space(a,'alpha'),wb=await space(b,'beta');
 const me=(await http.get('/auth/me').set('Authorization',a).expect(200)).body;expect(me.role).toBe('CLIENTE');expect(me.memberships[0].role).toBe('OWNER');
 const date=new Date(Date.now()+3*86400000).toISOString().slice(0,10),root='/public/barbershops/';
 const dto={serviceId:wa.s.id,professionalId:wa.p.id,date,time:'09:00'};
 expect((await http.get(root+wa.slug).expect(200)).body.bookingEnabled).toBe(true);
 const availability=await http.get(root+wa.slug+'/availability').query({serviceId:wa.s.id,professionalId:wa.p.id,date}).expect(200);expect(availability.body.slots).toContain('09:00');expect(Object.keys(availability.body)).toEqual(['date','slots']);
 await http.post(root+wa.slug+'/bookings').send(dto).expect(401);
 await http.post(root+wa.slug+'/bookings').set('Authorization',c).send({...dto,professionalId:wb.p.id}).expect(404);
 const race=await Promise.all([http.post(root+wa.slug+'/bookings').set('Authorization',c).send(dto),http.post(root+wa.slug+'/bookings').set('Authorization',d).send({...dto,time:'09:15'})]);
 expect(race.map(r=>r.status).sort()).toEqual([201,409]);const winner=race.find(r=>r.status===201)!;const winnerAuth=race[0].status===201?c:d,loserAuth=winnerAuth===c?d:c;
 await http.post(root+wb.slug+'/bookings').set('Authorization',c).send({...dto,serviceId:wb.s.id,professionalId:wb.p.id}).expect(201);
 await http.get('/workspaces/'+wa.id+'/bookings').set('Authorization',b).expect(404);
 expect((await http.get('/workspaces/'+wa.id+'/bookings').set('Authorization',a).expect(200)).body).toHaveLength(1);
 expect((await http.get('/bookings/mine').set('Authorization',winnerAuth).expect(200)).body.some(x=>x.id===winner.body.id)).toBe(true);
 await http.patch('/bookings/mine/'+winner.body.id+'/cancel').set('Authorization',loserAuth).expect(404);
 await http.patch('/bookings/mine/'+winner.body.id+'/cancel').set('Authorization',winnerAuth).expect(200);
 await http.post(root+wa.slug+'/bookings').set('Authorization',d).send(dto).expect(201);
 await http.patch('/workspaces/'+wa.id+'/booking-settings').set('Authorization',a).send({enabled:false,open:540,close:1080,days:[1]}).expect(200);
 await http.get(root+wa.slug+'/availability').query({serviceId:wa.s.id,professionalId:wa.p.id,date}).expect(404);
 await http.post(root+wa.slug+'/bookings').set('Authorization',c).send(dto).expect(404);
 });
});
