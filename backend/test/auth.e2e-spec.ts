import { TestContext } from './helpers';

describe('Auth (e2e)', () => {
  const ctx = new TestContext();

  beforeAll(() => ctx.init());
  afterAll(() => ctx.cleanup());

  it('serves the health check without auth', async () => {
    await ctx.http().get('/').expect(200, { service: 'backend', status: 'ok' });
  });

  it('rejects protected routes without a token', async () => {
    await ctx.http().get('/cases').expect(401);
    await ctx.http().get('/clients').expect(401);
    await ctx.http().get('/cases').set('Authorization', 'Bearer not-a-jwt').expect(401);
  });

  it('rejects bad credentials and audits the failure', async () => {
    const since = new Date();
    await ctx.http().post('/auth/login').send({ email: ctx.admin.email, password: 'wrong' }).expect(401);
    const failure = await ctx.prisma.auditLog.findFirst({
      where: { action: 'login_failure', entityId: ctx.admin.id, createdAt: { gte: since } },
    });
    expect(failure).not.toBeNull();
  });

  it('audits a successful login', async () => {
    const since = new Date();
    await ctx.login(ctx.admin.email, ctx.admin.password);
    const success = await ctx.prisma.auditLog.findFirst({
      where: { action: 'login_success', userId: ctx.admin.id, createdAt: { gte: since } },
    });
    expect(success).not.toBeNull();
  });

  it('validates the login body', async () => {
    await ctx.http().post('/auth/login').send({ email: { $ne: 1 }, password: 'x' }).expect(400);
  });

  it('rotates refresh tokens and revokes them on logout', async () => {
    const session = await ctx.login(ctx.admin.email, ctx.admin.password);

    const refreshed = await ctx.http()
      .post('/auth/refresh')
      .send({ refreshToken: session.refreshToken })
      .expect(201);
    expect(refreshed.body.accessToken).toEqual(expect.any(String));
    expect(refreshed.body.refreshToken).not.toBe(session.refreshToken);

    // The used token is single-use.
    await ctx.http().post('/auth/refresh').send({ refreshToken: session.refreshToken }).expect(401);

    await ctx.http().post('/auth/logout').send({ refreshToken: refreshed.body.refreshToken }).expect(201);
    await ctx.http()
      .post('/auth/refresh')
      .send({ refreshToken: refreshed.body.refreshToken })
      .expect(401);
  });

  it('lets each user read and change their own reminder channels', async () => {
    const { user } = await ctx.createPortalClient();
    const auth = { Authorization: `Bearer ${user!.token}` };

    const initial = await ctx.http().get('/users/me/preferences').set(auth).expect(200);
    expect(initial.body).toMatchObject({ notifyEmail: true, notifySms: false, notifyWhatsapp: false });

    const updated = await ctx.http()
      .patch('/users/me/preferences')
      .set(auth)
      .send({ notifySms: true, notifyWhatsapp: true })
      .expect(200);
    expect(updated.body).toMatchObject({ notifySms: true, notifyWhatsapp: true });

    await ctx.http().patch('/users/me/preferences').set(auth).send({ notifySms: 'yes' }).expect(400);
    await ctx.http().patch('/users/me/preferences').set(auth).send({}).expect(400);
  });

  it('restricts the delivery log to admins', async () => {
    const { user } = await ctx.createPortalClient();
    await ctx.http().get('/messaging/deliveries').set('Authorization', `Bearer ${user!.token}`).expect(403);
    await ctx.http().get('/messaging/deliveries').set('Authorization', `Bearer ${ctx.admin.token}`).expect(200);
  });

  it('blocks a new client portal account until the temporary password is changed', async () => {
    const { email, tempPassword } = await ctx.createPortalClient({ activate: false });
    const first = await ctx.login(email, tempPassword);
    expect(first.user.mustChangePassword).toBe(true);

    await ctx.http().get('/cases').set('Authorization', `Bearer ${first.accessToken}`).expect(403);

    await ctx.http()
      .post('/users/me/password')
      .set('Authorization', `Bearer ${first.accessToken}`)
      .send({ currentPassword: tempPassword, newPassword: 'Another-Passw0rd!' })
      .expect(201);

    const ready = await ctx.login(email, 'Another-Passw0rd!');
    expect(ready.user.mustChangePassword).toBe(false);
    await ctx.http().get('/cases').set('Authorization', `Bearer ${ready.accessToken}`).expect(200);
  });
});
