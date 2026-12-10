import { ReminderService } from '../src/modules/reminders/reminder.service';
import { TestContext, TestUser } from './helpers';

const DAY = 24 * 60 * 60 * 1000;

describe('Automatic reminders (e2e)', () => {
  const ctx = new TestContext();
  let reminders: ReminderService;
  let lawyer: TestUser;
  let client: TestUser;
  let caseId: string;
  let originalSettings: Record<string, unknown>;
  const t0 = new Date();

  const run = (now: Date) => reminders.run({ now, caseIds: [caseId] });

  beforeAll(async () => {
    await ctx.init();
    reminders = ctx.app.get(ReminderService);

    // Pin the settings these tests rely on, and restore them afterwards.
    const s = await ctx.prisma.systemSettings.upsert({
      where: { id: 'default' },
      create: { id: 'default' },
      update: {},
    });
    originalSettings = {
      remindersEnabled: s.remindersEnabled,
      courtDateReminderDays: s.courtDateReminderDays,
      appointmentReminderHours: s.appointmentReminderHours,
      staleCaseDays: s.staleCaseDays,
      clientUpdateFrequency: s.clientUpdateFrequency,
    };
    await ctx.prisma.systemSettings.update({
      where: { id: 'default' },
      data: {
        remindersEnabled: true,
        courtDateReminderDays: [7, 1],
        appointmentReminderHours: 24,
        staleCaseDays: 14,
        clientUpdateFrequency: 'weekly',
      },
    });

    lawyer = await ctx.createStaff('lawyer');
    const portal = await ctx.createPortalClient();
    client = portal.user!;
    caseId = (await ctx.createCase({ clientId: portal.clientId, assigneeId: lawyer.id })).id;
    await ctx.http()
      .patch(`/cases/${caseId}`)
      .set('Authorization', `Bearer ${ctx.admin.token}`)
      .send({ courtDate: new Date(t0.getTime() + 3 * DAY).toISOString() })
      .expect(200);
  });

  afterAll(async () => {
    await ctx.prisma.systemSettings.update({ where: { id: 'default' }, data: originalSettings });
    await ctx.cleanup();
  });

  it('sends the 7-day court date reminder once to the lawyer and the client', async () => {
    const first = await run(t0);
    expect(first.court_date).toBe(2);
    expect((await run(t0)).court_date).toBe(0); // deduplicated

    for (const user of [lawyer, client]) {
      const note = await ctx.prisma.notification.findFirst({
        where: { userId: user.id, type: 'reminder', entityId: caseId },
      });
      expect(note?.title).toMatch(/^Court date in 3 days:/);
    }
    // Client gets it on email too (default channel, log provider).
    const delivery = await ctx.prisma.messageDelivery.findFirst({
      where: { userId: client.id, context: { startsWith: `reminder:court_date:${caseId}` } },
    });
    expect(delivery).toMatchObject({ channel: 'email', status: 'sent' });
  });

  it('sends the 1-day reminder when the date gets close', async () => {
    const courtDate = (await ctx.prisma.case.findUniqueOrThrow({ where: { id: caseId } })).courtDate!;
    const result = await run(new Date(courtDate.getTime() - 12 * 60 * 60 * 1000));
    expect(result.court_date).toBe(2);
  });

  it('reminds again when the court date is rescheduled', async () => {
    const newDate = new Date(t0.getTime() + 5 * DAY);
    await ctx.http()
      .patch(`/cases/${caseId}`)
      .set('Authorization', `Bearer ${ctx.admin.token}`)
      .send({ courtDate: newDate.toISOString() })
      .expect(200);
    expect((await run(t0)).court_date).toBe(2);
  });

  it('reminds the client, the assigned lawyer and the creator before an appointment', async () => {
    await ctx.http()
      .post('/appointments')
      .set('Authorization', `Bearer ${ctx.admin.token}`)
      .send({
        title: 'Strategy meeting',
        type: 'meeting',
        caseId,
        startsAt: new Date(t0.getTime() + 5 * 60 * 60 * 1000).toISOString(),
      })
      .expect(201);
    const result = await run(t0);
    expect(result.appointment).toBe(3); // client portal user, lawyer, admin creator
    expect((await run(t0)).appointment).toBe(0);
  });

  it('nudges the lawyer about a stale case and sends the client a periodic update', async () => {
    const future = new Date(t0.getTime() + 20 * DAY);
    const result = await run(future);
    expect(result.stale_case).toBe(1);
    expect(result.client_update).toBe(1);

    const nudge = await ctx.prisma.notification.findFirst({
      where: { userId: lawyer.id, title: { startsWith: 'No activity' } },
    });
    expect(nudge).not.toBeNull();
    const update = await ctx.prisma.notification.findFirst({
      where: { userId: client.id, title: { startsWith: 'Case update:' } },
    });
    expect(update?.body).toContain('Status: open');

    // Same week: nothing new.
    const again = await run(new Date(future.getTime() + 60 * 60 * 1000));
    expect(again.client_update).toBe(0);
    expect(again.stale_case).toBe(0);
  });

  it('does nothing when reminders are disabled', async () => {
    await ctx.prisma.systemSettings.update({ where: { id: 'default' }, data: { remindersEnabled: false } });
    const result = await run(new Date(t0.getTime() + 60 * DAY));
    expect(result).toEqual({ court_date: 0, appointment: 0, stale_case: 0, client_update: 0 });
    await ctx.prisma.systemSettings.update({ where: { id: 'default' }, data: { remindersEnabled: true } });
  });

  it('only lets admins trigger a run and change reminder settings', async () => {
    await ctx.http().post('/reminders/run').set('Authorization', `Bearer ${lawyer.token}`).expect(403);
    await ctx.http()
      .patch('/settings')
      .set('Authorization', `Bearer ${ctx.admin.token}`)
      .send({ courtDateReminderDays: [0] })
      .expect(400);
    await ctx.http()
      .patch('/settings')
      .set('Authorization', `Bearer ${ctx.admin.token}`)
      .send({ clientUpdateFrequency: 'daily' })
      .expect(400);
  });
});
