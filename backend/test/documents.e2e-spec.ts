import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { TestContext, TestUser } from './helpers';

describe('Documents (e2e)', () => {
  const ctx = new TestContext();
  let client: TestUser;
  let caseId: string;

  beforeAll(async () => {
    await ctx.init();
    const portal = await ctx.createPortalClient();
    client = portal.user!;
    caseId = (await ctx.createCase({ clientId: portal.clientId })).id;
  });
  afterAll(() => ctx.cleanup());

  const auth = (user: TestUser) => ({ Authorization: `Bearer ${user.token}` });
  const ids = (body: { id: string }[]) => body.map((d) => d.id);

  describe('upload hardening', () => {
    let uploadCaseId: string;
    beforeAll(async () => {
      uploadCaseId = (await ctx.createCase()).id;
    });

    it.each(['../../e2e-escape.pdf', '..\\..\\e2e-escape.pdf'])(
      'strips path segments from %j',
      async (name) => {
        const res = await ctx.upload(ctx.admin.token, { caseId: uploadCaseId }, name).expect(201);
        expect(res.body.filename).toBe('e2e-escape.pdf');
        for (const dir of [os.tmpdir(), path.dirname(os.tmpdir())]) {
          expect(fs.existsSync(path.join(dir, 'e2e-escape.pdf'))).toBe(false);
        }
      },
    );

    it('rejects disallowed file types', async () => {
      await ctx.upload(ctx.admin.token, { caseId: uploadCaseId }, 'payload.exe').expect(400);
    });

    it('rejects an unknown provider', async () => {
      await ctx.upload(ctx.admin.token, { caseId: uploadCaseId, provider: 'ftp' }).expect(400);
    });
  });

  describe('client sharing', () => {
    let privateDoc: { id: string };
    let sharedDoc: { id: string };

    beforeAll(async () => {
      privateDoc = (await ctx.upload(ctx.admin.token, { caseId }, 'private.pdf').expect(201)).body;
      sharedDoc = (
        await ctx.upload(ctx.admin.token, { caseId, sharedWithClient: 'true' }, 'shared.pdf').expect(201)
      ).body;
    });

    it('defaults staff uploads to private', async () => {
      const doc = await ctx.prisma.document.findUniqueOrThrow({ where: { id: privateDoc.id } });
      expect(doc.sharedWithClient).toBe(false);
    });

    it('hides private documents from the client everywhere', async () => {
      const list = await ctx.http().get('/documents').set(auth(client)).expect(200);
      expect(ids(list.body)).toContain(sharedDoc.id);
      expect(ids(list.body)).not.toContain(privateDoc.id);

      const detail = await ctx.http().get(`/cases/${caseId}`).set(auth(client)).expect(200);
      expect(ids(detail.body.documents)).toEqual([sharedDoc.id]);

      await ctx.http().get(`/documents/${privateDoc.id}/access`).set(auth(client)).expect(403);
      await ctx.http().get(`/documents/${privateDoc.id}/download`).set(auth(client)).expect(403);
      await ctx.http().get(`/documents/${privateDoc.id}/versions`).set(auth(client)).expect(403);
      await ctx.http().get(`/documents/${sharedDoc.id}/access`).set(auth(client)).expect(200);
    });

    it('shows staff every document with its visibility', async () => {
      const detail = await ctx.http().get(`/cases/${caseId}`).set(auth(ctx.admin)).expect(200);
      expect(ids(detail.body.documents).sort()).toEqual([privateDoc.id, sharedDoc.id].sort());
    });

    it('keeps new versions private, then shares the whole chain and notifies the client', async () => {
      const v2 = (
        await ctx.upload(ctx.admin.token, { replacesDocumentId: privateDoc.id }, 'private-v2.pdf').expect(201)
      ).body;
      expect(v2).toMatchObject({ version: 2, sharedWithClient: false });

      await ctx.http().patch(`/documents/${v2.id}`).set(auth(client)).send({ sharedWithClient: true }).expect(403);
      await ctx.http()
        .patch(`/documents/${v2.id}`)
        .set(auth(ctx.admin))
        .send({ sharedWithClient: 'true' })
        .expect(400);

      const shared = await ctx.http()
        .patch(`/documents/${v2.id}`)
        .set(auth(ctx.admin))
        .send({ sharedWithClient: true })
        .expect(200);
      expect(shared.body.sharedWithClient).toBe(true);

      const versions = await ctx.http().get(`/documents/${v2.id}/versions`).set(auth(client)).expect(200);
      expect(ids(versions.body).sort()).toEqual([privateDoc.id, v2.id].sort());

      const note = await ctx.prisma.notification.findFirst({
        where: { userId: client.id, entityId: v2.id, type: 'document' },
      });
      expect(note?.title).toContain('private-v2.pdf');

      // Also sent on the client's external channels (email on by default; log provider).
      const delivery = await ctx.prisma.messageDelivery.findFirst({
        where: { userId: client.id, context: `document_shared:${v2.id}` },
      });
      expect(delivery).toMatchObject({ channel: 'email', status: 'sent', recipient: client.email });
    });

    it('always shares a client’s own upload', async () => {
      const res = await ctx.upload(client.token, { caseId, sharedWithClient: 'false' }, 'mine.pdf').expect(201);
      expect(res.body.sharedWithClient).toBe(true);
    });

    it('requires clients to upload to one of their own cases', async () => {
      await ctx.upload(client.token, {}, 'no-case.pdf').expect(400);
      const other = await ctx.createCase();
      await ctx.upload(client.token, { caseId: other.id }, 'other.pdf').expect(403);
    });
  });
});
