import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import { summarize } from '../hearing-reports/hearing-report-rules';
import {
  DAY_MS,
  HOUR_MS,
  clientUpdatePeriod,
  dueCourtDateOffset,
  formatDate,
  normalizeFrequency,
  relativeDays,
  staleBucket,
} from './reminder-rules';

const OPEN_STATUSES = ['open', 'pending'];

type ReminderKind = 'court_date' | 'appointment' | 'stale_case' | 'client_update';

export type ReminderRunResult = Record<ReminderKind, number>;

export type ReminderRunOptions = {
  /** Evaluate as of this time (default: now). */
  now?: Date;
  /** Limit the run to these cases (and their appointments). */
  caseIds?: string[];
};

/**
 * Sends automatic reminders for open cases on a schedule:
 * - court date / hearing: assigned lawyer + client, N days before (settings)
 * - appointments: client, assigned lawyer and creator, N hours before
 * - stale case: assigned lawyer (or admins) when a case has no activity for N days
 * - periodic client update: weekly or monthly status summary to the client
 *
 * Each reminder goes to in-app notifications and the recipient's opted-in
 * external channels. ReminderLog keys make every reminder send at most once.
 */
@Injectable()
export class ReminderService {
  private readonly logger = new Logger(ReminderService.name);
  private running = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
  ) {}

  @Cron(CronExpression.EVERY_30_MINUTES, {
    name: 'reminders',
    disabled: process.env.REMINDERS_CRON_DISABLED === 'true',
  })
  async scheduledRun() {
    if (this.running) return;
    this.running = true;
    try {
      const result = await this.run();
      const total = Object.values(result).reduce((a, b) => a + b, 0);
      if (total > 0) this.logger.log(`Reminders sent: ${JSON.stringify(result)}`);
    } catch (err) {
      this.logger.error(`Reminder run failed: ${err instanceof Error ? err.message : err}`);
    } finally {
      this.running = false;
    }
  }

  async run(options: ReminderRunOptions = {}): Promise<ReminderRunResult> {
    const now = options.now ?? new Date();
    const settings = await this.prisma.systemSettings.findUnique({ where: { id: 'default' } });
    const result: ReminderRunResult = { court_date: 0, appointment: 0, stale_case: 0, client_update: 0 };
    if (settings && !settings.remindersEnabled) return result;

    const cfg = {
      timezone: settings?.timezone ?? 'Africa/Accra',
      courtDays: settings?.courtDateReminderDays?.length ? settings.courtDateReminderDays : [7, 1],
      appointmentHours: settings?.appointmentReminderHours ?? 24,
      staleDays: settings?.staleCaseDays ?? 14,
      frequency: normalizeFrequency(settings?.clientUpdateFrequency),
    };
    const caseFilter: Prisma.CaseWhereInput = options.caseIds ? { id: { in: options.caseIds } } : {};

    result.court_date = await this.courtDateReminders(now, cfg, caseFilter);
    result.appointment = await this.appointmentReminders(now, cfg, options.caseIds);
    result.stale_case = await this.staleCaseReminders(now, cfg, caseFilter);
    result.client_update = await this.clientUpdates(now, cfg, caseFilter);
    return result;
  }

  // ---------------------------------------------------------------- court dates

  private async courtDateReminders(
    now: Date,
    cfg: { timezone: string; courtDays: number[] },
    caseFilter: Prisma.CaseWhereInput,
  ) {
    const horizon = new Date(now.getTime() + Math.max(...cfg.courtDays) * DAY_MS);
    const cases = await this.prisma.case.findMany({
      where: { ...caseFilter, status: { in: OPEN_STATUSES }, courtDate: { gt: now, lte: horizon } },
      select: {
        id: true,
        title: true,
        courtDate: true,
        assigneeId: true,
        client: { select: { isActive: true, portalUser: { select: { id: true } } } },
      },
    });

    let sent = 0;
    for (const c of cases) {
      const offset = dueCourtDateOffset(now, c.courtDate!, cfg.courtDays);
      if (offset === null) continue;
      const when = relativeDays(now, c.courtDate!);
      const date = formatDate(c.courtDate!, cfg.timezone);
      for (const userId of this.caseRecipients(c)) {
        const ok = await this.send({
          kind: 'court_date',
          key: `court_date:${c.id}:${c.courtDate!.toISOString()}:${offset}d:${userId}`,
          entityId: c.id,
          userId,
          title: `Court date ${when}: ${c.title}`,
          body: `The hearing is scheduled for ${date}.`,
          href: `/cases/${c.id}`,
        });
        if (ok) sent += 1;
      }
    }
    return sent;
  }

  // --------------------------------------------------------------- appointments

  private async appointmentReminders(
    now: Date,
    cfg: { timezone: string; appointmentHours: number },
    caseIds?: string[],
  ) {
    if (cfg.appointmentHours <= 0) return 0;
    const horizon = new Date(now.getTime() + cfg.appointmentHours * HOUR_MS);
    const appointments = await this.prisma.appointment.findMany({
      where: {
        status: 'scheduled',
        startsAt: { gt: now, lte: horizon },
        ...(caseIds ? { caseId: { in: caseIds } } : {}),
      },
      select: {
        id: true,
        title: true,
        type: true,
        startsAt: true,
        createdById: true,
        client: { select: { isActive: true, portalUser: { select: { id: true } } } },
        case: {
          select: {
            assigneeId: true,
            client: { select: { isActive: true, portalUser: { select: { id: true } } } },
          },
        },
      },
    });

    let sent = 0;
    for (const a of appointments) {
      const client = a.client ?? a.case?.client ?? null;
      const recipients = new Set<string>();
      if (client?.isActive && client.portalUser) recipients.add(client.portalUser.id);
      if (a.case?.assigneeId) recipients.add(a.case.assigneeId);
      if (a.createdById) recipients.add(a.createdById);

      const when = formatDate(a.startsAt, cfg.timezone, true);
      for (const userId of recipients) {
        const ok = await this.send({
          kind: 'appointment',
          key: `appointment:${a.id}:${a.startsAt.toISOString()}:${userId}`,
          entityId: a.id,
          userId,
          title: `Upcoming ${a.type}: ${a.title}`,
          body: `Scheduled for ${when}.`,
          href: `/appointments/${a.id}`,
        });
        if (ok) sent += 1;
      }
    }
    return sent;
  }

  // ----------------------------------------------------------------- stale cases

  private async staleCaseReminders(
    now: Date,
    cfg: { timezone: string; staleDays: number },
    caseFilter: Prisma.CaseWhereInput,
  ) {
    if (cfg.staleDays <= 0) return 0;
    const cutoff = new Date(now.getTime() - cfg.staleDays * DAY_MS);
    const cases = await this.prisma.case.findMany({
      where: { ...caseFilter, status: { in: OPEN_STATUSES }, updatedAt: { lt: cutoff } },
      select: {
        id: true,
        title: true,
        updatedAt: true,
        assigneeId: true,
        timelineEvents: { orderBy: { createdAt: 'desc' }, take: 1, select: { createdAt: true } },
      },
    });

    let admins: string[] | null = null;
    let sent = 0;
    for (const c of cases) {
      const lastActivity = new Date(
        Math.max(c.updatedAt.getTime(), c.timelineEvents[0]?.createdAt.getTime() ?? 0),
      );
      if (lastActivity >= cutoff) continue;

      let recipients: string[];
      if (c.assigneeId) {
        recipients = [c.assigneeId];
      } else {
        admins ??= (
          await this.prisma.user.findMany({ where: { role: 'admin' }, select: { id: true } })
        ).map((u) => u.id);
        recipients = admins;
      }

      const bucket = staleBucket(now, cfg.staleDays);
      for (const userId of recipients) {
        const ok = await this.send({
          kind: 'stale_case',
          key: `stale_case:${c.id}:${bucket}:${userId}`,
          entityId: c.id,
          userId,
          title: `No activity for ${cfg.staleDays}+ days: ${c.title}`,
          body: `Last activity ${formatDate(lastActivity, cfg.timezone)}${
            c.assigneeId ? '' : ' (no lawyer assigned)'
          }. Add an update or hearing report.`,
          href: `/cases/${c.id}`,
        });
        if (ok) sent += 1;
      }
    }
    return sent;
  }

  // ------------------------------------------------------------- client updates

  private async clientUpdates(
    now: Date,
    cfg: { timezone: string; frequency: 'off' | 'weekly' | 'monthly' },
    caseFilter: Prisma.CaseWhereInput,
  ) {
    const period = clientUpdatePeriod(now, cfg.frequency);
    if (!period) return 0;

    const cases = await this.prisma.case.findMany({
      where: {
        ...caseFilter,
        status: { in: OPEN_STATUSES },
        // Give brand-new cases a day before their first periodic update.
        createdAt: { lt: new Date(now.getTime() - DAY_MS) },
        client: { isActive: true, portalUser: { isNot: null } },
      },
      select: {
        id: true,
        title: true,
        status: true,
        courtDate: true,
        client: { select: { portalUser: { select: { id: true } } } },
        _count: { select: { documents: { where: { sharedWithClient: true, isLatest: true } } } },
        hearingReports: {
          where: { status: 'published' },
          orderBy: { hearingDate: 'desc' },
          take: 1,
          select: { hearingDate: true, outcome: true },
        },
      },
    });

    let sent = 0;
    for (const c of cases) {
      const userId = c.client?.portalUser?.id;
      if (!userId) continue;
      const nextCourt =
        c.courtDate && c.courtDate > now ? formatDate(c.courtDate, cfg.timezone) : 'not scheduled';
      const ok = await this.send({
        kind: 'client_update',
        key: `client_update:${c.id}:${period}:${userId}`,
        entityId: c.id,
        userId,
        title: `Case update: ${c.title}`,
        body: this.clientUpdateBody(c, nextCourt, cfg.timezone),
        href: `/cases/${c.id}`,
      });
      if (ok) sent += 1;
    }
    return sent;
  }

  // -------------------------------------------------------------------- helpers

  private clientUpdateBody(
    c: {
      status: string;
      _count: { documents: number };
      hearingReports: { hearingDate: Date; outcome: string }[];
    },
    nextCourt: string,
    timezone: string,
  ) {
    const parts = [
      `Status: ${c.status}.`,
      `Next court date: ${nextCourt}.`,
      `Shared documents: ${c._count.documents}.`,
    ];
    const latest = c.hearingReports[0];
    if (latest) {
      parts.push(
        `Latest hearing (${formatDate(latest.hearingDate, timezone)}): ${summarize(latest.outcome, 120)}`,
      );
    }
    return parts.join(' ');
  }

  private caseRecipients(c: {
    assigneeId: string | null;
    client: { isActive: boolean; portalUser: { id: string } | null } | null;
  }) {
    const ids = new Set<string>();
    if (c.assigneeId) ids.add(c.assigneeId);
    if (c.client?.isActive && c.client.portalUser) ids.add(c.client.portalUser.id);
    return [...ids];
  }

  /** Claim the reminder key, then notify. Returns false if it was already sent. */
  private async send(input: {
    kind: ReminderKind;
    key: string;
    entityId: string;
    userId: string;
    title: string;
    body: string;
    href: string;
  }) {
    try {
      await this.prisma.reminderLog.create({
        data: { key: input.key, kind: input.kind, entityId: input.entityId, userId: input.userId },
      });
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') return false;
      throw err;
    }

    await this.notifications.notifyUser(
      {
        userId: input.userId,
        title: input.title,
        body: input.body,
        type: 'reminder',
        entity: input.kind === 'appointment' ? 'Appointment' : 'Case',
        entityId: input.entityId,
        href: input.href,
      },
      { external: true, context: `reminder:${input.key}` },
    );
    return true;
  }
}
