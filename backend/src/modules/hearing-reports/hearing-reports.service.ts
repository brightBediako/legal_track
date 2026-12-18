import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PortalScopeService } from '../../common/portal-scope.service';
import { PrismaService } from '../../database/prisma.service';
import { AuditService } from '../audit/audit.service';
import { NotificationsService } from '../notifications/notifications.service';
import { formatDate } from '../reminders/reminder-rules';
import { lockedFields, summarize, toClientReport } from './hearing-report-rules';

type Actor = { userId?: string; role?: string };

const OPEN_STATUSES = ['open', 'pending'];

const reportSelect = {
  id: true,
  caseId: true,
  hearingDate: true,
  outcome: true,
  nextSteps: true,
  nextHearingDate: true,
  internalNotes: true,
  status: true,
  publishedAt: true,
  createdAt: true,
  updatedAt: true,
  author: { select: { id: true, name: true, role: true } },
} as const;

type ReportRow = Prisma.HearingReportGetPayload<{ select: typeof reportSelect }>;

@Injectable()
export class HearingReportsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
    private readonly portal: PortalScopeService,
  ) {}

  async listForCase(caseId: string, actor?: Actor) {
    const { userId, role } = this.portal.requireActor(actor);
    await this.portal.assertCaseAccess({ userId, role, caseId });

    const isClient = this.portal.isClientRole(role);
    const rows = await this.prisma.hearingReport.findMany({
      where: { caseId, ...(isClient ? { status: 'published' } : {}) },
      orderBy: [{ hearingDate: 'desc' }, { createdAt: 'desc' }],
      select: reportSelect,
    });
    return isClient ? rows.map((r) => toClientReport(r)) : rows;
  }

  async getById(id: string, actor?: Actor) {
    const { role } = this.portal.requireActor(actor);
    const report = await this.loadAccessible(id, actor);
    if (this.portal.isClientRole(role)) {
      // Drafts do not exist as far as the client is concerned.
      if (report.status !== 'published') throw new NotFoundException('hearing report not found');
      return toClientReport(report);
    }
    return report;
  }

  async create(
    caseId: string,
    input: {
      hearingDate: string;
      outcome: string;
      nextSteps?: string;
      nextHearingDate?: string;
      internalNotes?: string;
      publish?: boolean;
    },
    actor?: Actor,
  ) {
    const { userId, role } = this.portal.requireActor(actor);
    this.assertAuthorRole(role);
    await this.portal.assertCaseAccess({ userId, role, caseId });

    const matter = await this.prisma.case.findUnique({ where: { id: caseId }, select: { id: true } });
    if (!matter) throw new NotFoundException('case not found');

    const outcome = input.outcome?.trim();
    if (!outcome) throw new BadRequestException('outcome is required');

    const created = await this.prisma.hearingReport.create({
      data: {
        caseId,
        hearingDate: this.parseDate(input.hearingDate, 'hearingDate')!,
        outcome,
        nextSteps: input.nextSteps?.trim() || null,
        nextHearingDate: this.parseDate(input.nextHearingDate, 'nextHearingDate'),
        internalNotes: input.internalNotes?.trim() || null,
        authorId: userId,
      },
      select: reportSelect,
    });

    await this.audit.logCreate('HearingReport', created.id, userId, {
      caseId,
      hearingDate: created.hearingDate,
    });

    return input.publish ? this.publish(created.id, actor) : created;
  }

  async update(
    id: string,
    input: {
      hearingDate?: string;
      outcome?: string;
      nextSteps?: string | null;
      nextHearingDate?: string | null;
      internalNotes?: string | null;
    },
    actor?: Actor,
  ) {
    const { userId, role } = this.portal.requireActor(actor);
    this.assertAuthorRole(role);
    const existing = await this.loadAccessible(id, actor);

    const data: Prisma.HearingReportUpdateInput = {};
    if (input.hearingDate !== undefined) {
      data.hearingDate = this.parseDate(input.hearingDate, 'hearingDate')!;
    }
    if (input.outcome !== undefined) {
      const outcome = input.outcome.trim();
      if (!outcome) throw new BadRequestException('outcome cannot be empty');
      data.outcome = outcome;
    }
    if (input.nextSteps !== undefined) data.nextSteps = input.nextSteps?.trim() || null;
    if (input.nextHearingDate !== undefined) {
      data.nextHearingDate = this.parseDate(input.nextHearingDate, 'nextHearingDate');
    }
    if (input.internalNotes !== undefined) data.internalNotes = input.internalNotes?.trim() || null;

    const fields = Object.keys(data);
    if (fields.length === 0) throw new BadRequestException('no fields to update');

    const locked = lockedFields(existing.status, fields);
    if (locked.length > 0) {
      throw new BadRequestException(
        `published reports can only change internal notes (not: ${locked.join(', ')})`,
      );
    }

    const updated = await this.prisma.hearingReport.update({
      where: { id },
      data,
      select: reportSelect,
    });
    await this.audit.logUpdate('HearingReport', id, userId, { caseId: existing.caseId, fields });
    return updated;
  }

  /**
   * Make a draft visible to the client: records a timeline event, moves the
   * case's court date to the next hearing (which re-arms court date reminders),
   * and notifies the client's portal user in-app and on their external channels.
   */
  async publish(id: string, actor?: Actor) {
    const { userId, role } = this.portal.requireActor(actor);
    this.assertAuthorRole(role);
    const existing = await this.loadAccessible(id, actor);
    if (existing.status === 'published') {
      throw new BadRequestException('hearing report is already published');
    }

    const now = new Date();
    const matter = await this.prisma.case.findUnique({
      where: { id: existing.caseId },
      select: {
        id: true,
        title: true,
        status: true,
        courtDate: true,
        client: { select: { isActive: true, portalUser: { select: { id: true } } } },
      },
    });
    if (!matter) throw new NotFoundException('case not found');

    const settings = await this.prisma.systemSettings.findFirst({ select: { timezone: true } });
    const tz = settings?.timezone ?? 'Africa/Accra';
    const next = existing.nextHearingDate;
    const moveCourtDate =
      !!next &&
      next > now &&
      OPEN_STATUSES.includes(matter.status) &&
      matter.courtDate?.getTime() !== next.getTime();

    const published = await this.prisma.$transaction(async (tx) => {
      const report = await tx.hearingReport.update({
        where: { id },
        data: { status: 'published', publishedAt: now },
        select: reportSelect,
      });
      await tx.caseTimelineEvent.create({
        data: {
          caseId: matter.id,
          type: 'hearing_report',
          title: `Hearing report published (${formatDate(existing.hearingDate, tz)})`,
          body: summarize(existing.outcome, 500),
          createdById: userId,
        },
      });
      if (moveCourtDate) {
        await tx.case.update({ where: { id: matter.id }, data: { courtDate: next } });
        await tx.caseTimelineEvent.create({
          data: {
            caseId: matter.id,
            type: 'court_date',
            title: 'Next court date set from hearing report',
            body: formatDate(next!, tz, true),
            createdById: userId,
          },
        });
      }
      return report;
    });

    await this.audit.log({
      action: 'publish',
      entity: 'HearingReport',
      entityId: id,
      userId,
      metadata: { caseId: matter.id, courtDateUpdated: moveCourtDate },
    });

    const portalUserId = matter.client?.isActive ? matter.client.portalUser?.id : undefined;
    if (portalUserId) {
      const nextLine = next && next > now ? ` Next hearing: ${formatDate(next, tz)}.` : '';
      await this.notifications.notifyUser(
        {
          userId: portalUserId,
          title: `Hearing report: ${matter.title}`,
          body: `Hearing on ${formatDate(existing.hearingDate, tz)}: ${summarize(existing.outcome)}${nextLine} Log in to the portal to read the full report.`,
          type: 'hearing_report',
          entity: 'HearingReport',
          entityId: id,
          href: `/cases/${matter.id}#hearing-reports`,
        },
        { external: true, context: `hearing_report:${id}` },
      );
    }

    return published;
  }

  async remove(id: string, actor?: Actor) {
    const { userId, role } = this.portal.requireActor(actor);
    this.assertAuthorRole(role);
    const existing = await this.loadAccessible(id, actor);
    if (existing.status === 'published') {
      throw new BadRequestException('published hearing reports cannot be deleted');
    }
    await this.prisma.hearingReport.delete({ where: { id } });
    await this.audit.logDelete('HearingReport', id, userId, { caseId: existing.caseId });
    return { deleted: true };
  }

  // -------------------------------------------------------------------- helpers

  /** Load a report and check the actor can see its case (404 before 403 leaks nothing extra). */
  private async loadAccessible(id: string, actor?: Actor): Promise<ReportRow> {
    const { userId, role } = this.portal.requireActor(actor);
    const report = await this.prisma.hearingReport.findUnique({ where: { id }, select: reportSelect });
    if (!report) throw new NotFoundException('hearing report not found');
    await this.portal.assertCaseAccess({ userId, role, caseId: report.caseId });
    return report;
  }

  /** Clerks are read-only; lawyers are further limited to assigned cases by assertCaseAccess. */
  private assertAuthorRole(role: string) {
    if (role !== 'admin' && role !== 'lawyer') {
      throw new ForbiddenException('only admins and the assigned lawyer can write hearing reports');
    }
  }

  private parseDate(raw: string | null | undefined, field: string): Date | null {
    if (raw === undefined || raw === null || raw === '') return null;
    const d = new Date(raw);
    if (Number.isNaN(d.getTime())) throw new BadRequestException(`${field} must be a valid date`);
    return d;
  }
}
