import { TestContext, TestUser } from './helpers';

const DAY = 24 * 60 * 60 * 1000;

describe('Hearing reports (e2e)', () => {
  const ctx = new TestContext();
  let lawyer: TestUser;
  let otherLawyer: TestUser;
  let clerk: TestUser;
  let client: TestUser;
  let caseId: string;

  const auth = (u: TestUser) => ({ Authorization: `Bearer ${u.token}` });
  const report = (overrides: Record<string, unknown> = {}) => ({
    hearingDate: new Date(Date.now() - DAY).toISOString(),
    outcome: 'Matter adjourned for the defence to file a response.',
    nextSteps: 'File reply within 14 days.',
    internalNotes: 'Judge seemed sceptical of our second argument.',
    ...overrides,
  });

  beforeAll(async () => {
    await ctx.init();
    lawyer = await ctx.createStaff('lawyer');
    otherLawyer = await ctx.createStaff('lawyer');
    clerk = await ctx.createStaff('clerk');
    const portal = await ctx.createPortalClient();
    client = portal.user!;
    caseId = (await ctx.createCase({ clientId: portal.clientId, assigneeId: lawyer.id })).id;
  });

  afterAll(() => ctx.cleanup());

  it('only admins and the assigned lawyer can write reports', async () => {
    await ctx.http().post(`/cases/${caseId}/hearing-reports`).set(auth(clerk)).send(report()).expect(403);
    await ctx.http().post(`/cases/${caseId}/hearing-reports`).set(auth(client)).send(report()).expect(403);
    await ctx.http()
      .post(`/cases/${caseId}/hearing-reports`)
      .set(auth(otherLawyer))
      .send(report())
      .expect(403);
    await ctx.http()
      .post(`/cases/${caseId}/hearing-reports`)
      .set(auth(lawyer))
      .send({ outcome: 'missing date' })
      .expect(400);
  });

  it('keeps drafts hidden from the client', async () => {
    const draft = await ctx.http()
      .post(`/cases/${caseId}/hearing-reports`)
      .set(auth(lawyer))
      .send(report())
      .expect(201);
    expect(draft.body).toMatchObject({ status: 'draft', publishedAt: null });

    const staffList = await ctx.http().get(`/cases/${caseId}/hearing-reports`).set(auth(clerk)).expect(200);
    expect(staffList.body).toHaveLength(1);

    const clientList = await ctx.http().get(`/cases/${caseId}/hearing-reports`).set(auth(client)).expect(200);
    expect(clientList.body).toHaveLength(0);
    await ctx.http().get(`/hearing-reports/${draft.body.id}`).set(auth(client)).expect(404);

    // Drafts can be edited and deleted.
    await ctx.http()
      .patch(`/hearing-reports/${draft.body.id}`)
      .set(auth(lawyer))
      .send({ outcome: 'Edited outcome' })
      .expect(200);
    await ctx.http().delete(`/hearing-reports/${draft.body.id}`).set(auth(clerk)).expect(403);
    await ctx.http().delete(`/hearing-reports/${draft.body.id}`).set(auth(lawyer)).expect(200);
  });

  it('publishing notifies the client, moves the court date and hides internal notes', async () => {
    const nextHearing = new Date(Date.now() + 21 * DAY);
    const created = await ctx.http()
      .post(`/cases/${caseId}/hearing-reports`)
      .set(auth(lawyer))
      .send(report({ nextHearingDate: nextHearing.toISOString() }))
      .expect(201);

    const published = await ctx.http()
      .post(`/hearing-reports/${created.body.id}/publish`)
      .set(auth(lawyer))
      .expect(200);
    expect(published.body.status).toBe('published');
    expect(published.body.publishedAt).toBeTruthy();
    await ctx.http().post(`/hearing-reports/${created.body.id}/publish`).set(auth(lawyer)).expect(400);

    const matter = await ctx.prisma.case.findUniqueOrThrow({ where: { id: caseId } });
    expect(matter.courtDate?.toISOString()).toBe(nextHearing.toISOString());
    const events = await ctx.prisma.caseTimelineEvent.findMany({ where: { caseId } });
    expect(events.map((e) => e.type)).toEqual(expect.arrayContaining(['hearing_report', 'court_date']));

    const note = await ctx.prisma.notification.findFirst({
      where: { userId: client.id, type: 'hearing_report', entityId: created.body.id },
    });
    expect(note?.href).toBe(`/cases/${caseId}#hearing-reports`);
    expect(note?.body).not.toContain('sceptical');
    const delivery = await ctx.prisma.messageDelivery.findFirst({
      where: { userId: client.id, context: `hearing_report:${created.body.id}` },
    });
    expect(delivery).toMatchObject({ channel: 'email', status: 'sent' });

    const clientList = await ctx.http().get(`/cases/${caseId}/hearing-reports`).set(auth(client)).expect(200);
    expect(clientList.body).toHaveLength(1);
    expect(clientList.body[0].outcome).toContain('adjourned');
    expect(clientList.body[0]).not.toHaveProperty('internalNotes');
    const single = await ctx.http().get(`/hearing-reports/${created.body.id}`).set(auth(client)).expect(200);
    expect(single.body).not.toHaveProperty('internalNotes');
  });

  it('freezes published reports except internal notes', async () => {
    const [existing] = await ctx.prisma.hearingReport.findMany({
      where: { caseId, status: 'published' },
    });
    await ctx.http()
      .patch(`/hearing-reports/${existing.id}`)
      .set(auth(lawyer))
      .send({ outcome: 'rewrite history' })
      .expect(400);
    await ctx.http()
      .patch(`/hearing-reports/${existing.id}`)
      .set(auth(ctx.admin))
      .send({ internalNotes: 'Follow up with registrar.' })
      .expect(200);
    await ctx.http().delete(`/hearing-reports/${existing.id}`).set(auth(lawyer)).expect(400);
  });

  it('other lawyers cannot read reports on cases they are not assigned to', async () => {
    await ctx.http().get(`/cases/${caseId}/hearing-reports`).set(auth(otherLawyer)).expect(403);
  });
});
