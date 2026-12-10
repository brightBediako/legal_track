import { TestContext, TestUser } from './helpers';

describe('RBAC and record scoping (e2e)', () => {
  const ctx = new TestContext();
  let lawyer: TestUser;
  let clerk: TestUser;
  let client: TestUser;
  let clientId: string;
  let assignedCase: { id: string };
  let otherCase: { id: string };
  let clientCase: { id: string };

  beforeAll(async () => {
    await ctx.init();
    lawyer = await ctx.createStaff('lawyer');
    clerk = await ctx.createStaff('clerk');
    const portal = await ctx.createPortalClient();
    client = portal.user!;
    clientId = portal.clientId;
    assignedCase = await ctx.createCase({ assigneeId: lawyer.id });
    otherCase = await ctx.createCase();
    clientCase = await ctx.createCase({ clientId });
  });
  afterAll(() => ctx.cleanup());

  const get = (path: string, user: TestUser) =>
    ctx.http().get(path).set('Authorization', `Bearer ${user.token}`);

  describe('role matrix', () => {
    it.each([
      ['/clients', { admin: 200, lawyer: 200, clerk: 200, client: 403 }],
      ['/cases', { admin: 200, lawyer: 200, clerk: 200, client: 200 }],
      ['/users', { admin: 200, lawyer: 403, clerk: 403, client: 403 }],
      ['/settings', { admin: 200, lawyer: 403, clerk: 403, client: 403 }],
      ['/audit-logs', { admin: 200, lawyer: 403, clerk: 403, client: 403 }],
      ['/protected/admin', { admin: 200, lawyer: 403, clerk: 403, client: 403 }],
    ] as const)('GET %s', async (path, expected) => {
      const users = { admin: ctx.admin, lawyer, clerk, client };
      for (const [role, status] of Object.entries(expected)) {
        const res = await get(path, users[role as keyof typeof users]);
        expect({ role, status: res.status }).toEqual({ role, status });
      }
    });

    it('only admins create staff users', async () => {
      await ctx.http()
        .post('/users')
        .set('Authorization', `Bearer ${clerk.token}`)
        .send({ name: 'x', email: 'x-e2e@example.com', phone: '0200000000', role: 'lawyer' })
        .expect(403);
    });

    it('only admins delete cases', async () => {
      await ctx.http()
        .delete(`/cases/${otherCase.id}`)
        .set('Authorization', `Bearer ${clerk.token}`)
        .expect(403);
    });
  });

  describe('lawyer scoping', () => {
    it('sees and edits assigned cases only', async () => {
      await get(`/cases/${assignedCase.id}`, lawyer).expect(200);
      await get(`/cases/${otherCase.id}`, lawyer).expect(403);
      await ctx.http()
        .patch(`/cases/${assignedCase.id}`)
        .set('Authorization', `Bearer ${lawyer.token}`)
        .send({ notes: 'updated by lawyer' })
        .expect(200);
      await ctx.http()
        .patch(`/cases/${otherCase.id}`)
        .set('Authorization', `Bearer ${lawyer.token}`)
        .send({ notes: 'nope' })
        .expect(403);
    });

    it('lists only assigned cases', async () => {
      const res = await get('/cases', lawyer).expect(200);
      expect(res.body.map((c: { id: string }) => c.id)).toEqual([assignedCase.id]);
    });

    it('cannot reassign a case to someone else', async () => {
      await ctx.http()
        .patch(`/cases/${assignedCase.id}`)
        .set('Authorization', `Bearer ${lawyer.token}`)
        .send({ assigneeId: ctx.admin.id })
        .expect(400);
    });

    it('gets a scoped dashboard', async () => {
      await get('/dashboard/summary', lawyer).expect(200);
      await get('/dashboard/search?q=e2e', lawyer).expect(200);
    });
  });

  describe('client scoping', () => {
    it('sees only cases for the linked client', async () => {
      const res = await get('/cases', client).expect(200);
      expect(res.body.map((c: { id: string }) => c.id)).toEqual([clientCase.id]);
      await get(`/cases/${clientCase.id}`, client).expect(200);
      await get(`/cases/${otherCase.id}`, client).expect(403);
    });

    it('never sees or searches internal notes and the staff timeline', async () => {
      const secret = `internal-${Date.now()}`;
      await ctx.http()
        .patch(`/cases/${clientCase.id}`)
        .set('Authorization', `Bearer ${ctx.admin.token}`)
        .send({ notes: `${secret} strategy` })
        .expect(200);
      await ctx.http()
        .post(`/cases/${clientCase.id}/timeline`)
        .set('Authorization', `Bearer ${ctx.admin.token}`)
        .send({ title: 'Staff note', body: secret })
        .expect(201);

      const detail = await get(`/cases/${clientCase.id}`, client).expect(200);
      expect(detail.body.notes).toBeNull();
      expect(detail.body.timelineEvents).toEqual([]);
      expect(JSON.stringify(detail.body)).not.toContain(secret);

      const list = await get('/cases', client).expect(200);
      expect(JSON.stringify(list.body)).not.toContain(secret);
      expect((await get(`/cases?q=${secret}`, client).expect(200)).body).toEqual([]);
      const search = await get(`/dashboard/search?q=${secret}`, client).expect(200);
      expect(search.body.cases).toEqual([]);

      // Staff still see everything.
      const staff = await get(`/cases/${clientCase.id}`, ctx.admin).expect(200);
      expect(staff.body.notes).toContain(secret);
      expect(staff.body.timelineEvents.length).toBeGreaterThan(0);
    });

    it('cannot create or update cases', async () => {
      await ctx.http()
        .post('/cases')
        .set('Authorization', `Bearer ${client.token}`)
        .send({ title: 'x', status: 'open' })
        .expect(403);
      await ctx.http()
        .patch(`/cases/${clientCase.id}`)
        .set('Authorization', `Bearer ${client.token}`)
        .send({ notes: 'x' })
        .expect(403);
    });
  });

  describe('validation', () => {
    it('returns 400 for malformed bodies and strips unknown fields', async () => {
      await ctx.http()
        .post('/cases')
        .set('Authorization', `Bearer ${ctx.admin.token}`)
        .send({ title: 123, status: 'open' })
        .expect(400);

      const res = await ctx.http()
        .post('/cases')
        .set('Authorization', `Bearer ${ctx.admin.token}`)
        .send({ title: 'e2e strip', status: 'open', id: 'not-a-real-id' })
        .expect(201);
      expect(res.body.id).not.toBe('not-a-real-id');
      await ctx.http().delete(`/cases/${res.body.id}`).set('Authorization', `Bearer ${ctx.admin.token}`);
    });
  });
});
