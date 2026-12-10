import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import * as fs from 'node:fs';
import * as path from 'node:path';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { PrismaService } from '../src/database/prisma.service';

export type Role = 'admin' | 'lawyer' | 'clerk' | 'client';

export type TestUser = { id: string; email: string; password: string; token: string };

const UPLOAD_ROOT = path.resolve(__dirname, '..', 'upload');
let seq = 0;
export const unique = (label: string) => `e2e-${label}-${Date.now()}-${++seq}`;

/**
 * Boots the real AppModule (same pipes/CORS as main.ts) and tracks every record
 * the tests create so `cleanup()` can remove them.
 */
export class TestContext {
  app!: INestApplication;
  prisma!: PrismaService;
  admin!: TestUser;

  private readonly created = {
    users: new Set<string>(),
    clients: new Set<string>(),
    cases: new Set<string>(),
  };

  async init() {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    this.app = configureApp(moduleRef.createNestApplication({ logger: ['error'] }));
    await this.app.init();
    this.prisma = this.app.get(PrismaService);

    const email = process.env.ADMIN_EMAIL!.trim().toLowerCase();
    const password = process.env.ADMIN_PASSWORD!;
    const session = await this.login(email, password);
    this.admin = { id: session.user.id, email, password, token: session.accessToken };
    return this;
  }

  http() {
    return request(this.app.getHttpServer());
  }

  async login(email: string, password: string) {
    const res = await this.http().post('/auth/login').send({ email, password });
    if (res.status !== 201 && res.status !== 200) {
      throw new Error(`login failed for ${email}: ${res.status} ${JSON.stringify(res.body)}`);
    }
    return res.body as {
      accessToken: string;
      refreshToken: string;
      user: { id: string; role: Role; clientId?: string | null; mustChangePassword?: boolean };
    };
  }

  /** First login uses the phone as a temporary password; change it so the account is usable. */
  private async activate(email: string, tempPassword: string): Promise<TestUser> {
    const first = await this.login(email, tempPassword);
    const password = 'E2e-Passw0rd!';
    const change = await this.http()
      .post('/users/me/password')
      .set('Authorization', `Bearer ${first.accessToken}`)
      .send({ currentPassword: tempPassword, newPassword: password });
    if (change.status >= 300) {
      throw new Error(`password change failed: ${change.status} ${JSON.stringify(change.body)}`);
    }
    const session = await this.login(email, password);
    return { id: session.user.id, email, password, token: session.accessToken };
  }

  async createStaff(role: 'admin' | 'lawyer' | 'clerk'): Promise<TestUser> {
    const email = `${unique(role)}@example.com`;
    const phone = '0201234567';
    const res = await this.http()
      .post('/users')
      .set('Authorization', `Bearer ${this.admin.token}`)
      .send({ name: `E2E ${role}`, email, phone, role });
    if (res.status !== 201) throw new Error(`create ${role}: ${res.status} ${JSON.stringify(res.body)}`);
    this.created.users.add(res.body.id);
    return this.activate(email, phone);
  }

  /** Registers a client profile (auto-creates the portal login). Returns the activated portal user. */
  async createPortalClient(opts: { activate?: boolean } = {}) {
    const email = `${unique('client')}@example.com`;
    const phone = '0247654321';
    const res = await this.http()
      .post('/clients')
      .set('Authorization', `Bearer ${this.admin.token}`)
      .send({ name: 'E2E Client', email, phone, location: 'Accra' });
    if (res.status !== 201) throw new Error(`create client: ${res.status} ${JSON.stringify(res.body)}`);
    const clientId: string = res.body.id;
    this.created.clients.add(clientId);
    const portal = await this.prisma.user.findUniqueOrThrow({ where: { clientId } });
    this.created.users.add(portal.id);
    if (opts.activate === false) {
      return { clientId, email, tempPassword: phone, user: undefined };
    }
    return { clientId, email, tempPassword: phone, user: await this.activate(email, phone) };
  }

  async createCase(body: { clientId?: string; assigneeId?: string; title?: string } = {}) {
    const res = await this.http()
      .post('/cases')
      .set('Authorization', `Bearer ${this.admin.token}`)
      .send({ title: body.title ?? unique('case'), status: 'open', ...body });
    if (res.status !== 201) throw new Error(`create case: ${res.status} ${JSON.stringify(res.body)}`);
    this.created.cases.add(res.body.id);
    return res.body as { id: string };
  }

  upload(token: string, fields: Record<string, string>, filename = 'brief.pdf') {
    let req = this.http()
      .post('/documents/upload')
      .set('Authorization', `Bearer ${token}`)
      .attach('file', Buffer.from('%PDF-1.4 e2e'), { filename, contentType: 'application/pdf' });
    for (const [k, v] of Object.entries(fields)) req = req.field(k, v);
    return req;
  }

  async cleanup() {
    if (!this.prisma) return;
    const caseIds = [...this.created.cases];
    const clientIds = [...this.created.clients];
    const userIds = [...this.created.users];

    const docs = await this.prisma.document.findMany({
      where: { caseId: { in: caseIds } },
      orderBy: { version: 'desc' },
    });
    for (const doc of docs) {
      await this.prisma.document.delete({ where: { id: doc.id } });
      if (doc.provider === 'local' && doc.providerKey) {
        fs.rmSync(path.join(UPLOAD_ROOT, doc.providerKey), { force: true });
      }
    }
    await this.prisma.appointment.deleteMany({
      where: { OR: [{ caseId: { in: caseIds } }, { clientId: { in: clientIds } }] },
    });
    await this.prisma.case.deleteMany({
      where: { OR: [{ id: { in: caseIds } }, { clientId: { in: clientIds } }] },
    });
    await this.prisma.messageDelivery.deleteMany({ where: { userId: { in: userIds } } });
    await this.prisma.reminderLog.deleteMany({ where: { userId: { in: userIds } } });
    await this.prisma.user.deleteMany({ where: { id: { in: userIds } } });
    await this.prisma.client.deleteMany({ where: { id: { in: clientIds } } });
    await this.app.close();
  }
}
