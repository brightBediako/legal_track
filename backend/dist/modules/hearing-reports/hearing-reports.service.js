"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.HearingReportsService = void 0;
const common_1 = require("@nestjs/common");
const portal_scope_service_1 = require("../../common/portal-scope.service");
const prisma_service_1 = require("../../database/prisma.service");
const audit_service_1 = require("../audit/audit.service");
const notifications_service_1 = require("../notifications/notifications.service");
const reminder_rules_1 = require("../reminders/reminder-rules");
const hearing_report_rules_1 = require("./hearing-report-rules");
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
};
let HearingReportsService = class HearingReportsService {
    constructor(prisma, audit, notifications, portal) {
        this.prisma = prisma;
        this.audit = audit;
        this.notifications = notifications;
        this.portal = portal;
    }
    async listForCase(caseId, actor) {
        const { userId, role } = this.portal.requireActor(actor);
        await this.portal.assertCaseAccess({ userId, role, caseId });
        const isClient = this.portal.isClientRole(role);
        const rows = await this.prisma.hearingReport.findMany({
            where: { caseId, ...(isClient ? { status: 'published' } : {}) },
            orderBy: [{ hearingDate: 'desc' }, { createdAt: 'desc' }],
            select: reportSelect,
        });
        return isClient ? rows.map((r) => (0, hearing_report_rules_1.toClientReport)(r)) : rows;
    }
    async getById(id, actor) {
        const { role } = this.portal.requireActor(actor);
        const report = await this.loadAccessible(id, actor);
        if (this.portal.isClientRole(role)) {
            if (report.status !== 'published')
                throw new common_1.NotFoundException('hearing report not found');
            return (0, hearing_report_rules_1.toClientReport)(report);
        }
        return report;
    }
    async create(caseId, input, actor) {
        const { userId, role } = this.portal.requireActor(actor);
        this.assertAuthorRole(role);
        await this.portal.assertCaseAccess({ userId, role, caseId });
        const matter = await this.prisma.case.findUnique({ where: { id: caseId }, select: { id: true } });
        if (!matter)
            throw new common_1.NotFoundException('case not found');
        const outcome = input.outcome?.trim();
        if (!outcome)
            throw new common_1.BadRequestException('outcome is required');
        const created = await this.prisma.hearingReport.create({
            data: {
                caseId,
                hearingDate: this.parseDate(input.hearingDate, 'hearingDate'),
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
    async update(id, input, actor) {
        const { userId, role } = this.portal.requireActor(actor);
        this.assertAuthorRole(role);
        const existing = await this.loadAccessible(id, actor);
        const data = {};
        if (input.hearingDate !== undefined) {
            data.hearingDate = this.parseDate(input.hearingDate, 'hearingDate');
        }
        if (input.outcome !== undefined) {
            const outcome = input.outcome.trim();
            if (!outcome)
                throw new common_1.BadRequestException('outcome cannot be empty');
            data.outcome = outcome;
        }
        if (input.nextSteps !== undefined)
            data.nextSteps = input.nextSteps?.trim() || null;
        if (input.nextHearingDate !== undefined) {
            data.nextHearingDate = this.parseDate(input.nextHearingDate, 'nextHearingDate');
        }
        if (input.internalNotes !== undefined)
            data.internalNotes = input.internalNotes?.trim() || null;
        const fields = Object.keys(data);
        if (fields.length === 0)
            throw new common_1.BadRequestException('no fields to update');
        const locked = (0, hearing_report_rules_1.lockedFields)(existing.status, fields);
        if (locked.length > 0) {
            throw new common_1.BadRequestException(`published reports can only change internal notes (not: ${locked.join(', ')})`);
        }
        const updated = await this.prisma.hearingReport.update({
            where: { id },
            data,
            select: reportSelect,
        });
        await this.audit.logUpdate('HearingReport', id, userId, { caseId: existing.caseId, fields });
        return updated;
    }
    async publish(id, actor) {
        const { userId, role } = this.portal.requireActor(actor);
        this.assertAuthorRole(role);
        const existing = await this.loadAccessible(id, actor);
        if (existing.status === 'published') {
            throw new common_1.BadRequestException('hearing report is already published');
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
        if (!matter)
            throw new common_1.NotFoundException('case not found');
        const settings = await this.prisma.systemSettings.findFirst({ select: { timezone: true } });
        const tz = settings?.timezone ?? 'Africa/Accra';
        const next = existing.nextHearingDate;
        const moveCourtDate = !!next &&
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
                    title: `Hearing report published (${(0, reminder_rules_1.formatDate)(existing.hearingDate, tz)})`,
                    body: (0, hearing_report_rules_1.summarize)(existing.outcome, 500),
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
                        body: (0, reminder_rules_1.formatDate)(next, tz, true),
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
            const nextLine = next && next > now ? ` Next hearing: ${(0, reminder_rules_1.formatDate)(next, tz)}.` : '';
            await this.notifications.notifyUser({
                userId: portalUserId,
                title: `Hearing report: ${matter.title}`,
                body: `Hearing on ${(0, reminder_rules_1.formatDate)(existing.hearingDate, tz)}: ${(0, hearing_report_rules_1.summarize)(existing.outcome)}${nextLine} Log in to the portal to read the full report.`,
                type: 'hearing_report',
                entity: 'HearingReport',
                entityId: id,
                href: `/cases/${matter.id}#hearing-reports`,
            }, { external: true, context: `hearing_report:${id}` });
        }
        return published;
    }
    async remove(id, actor) {
        const { userId, role } = this.portal.requireActor(actor);
        this.assertAuthorRole(role);
        const existing = await this.loadAccessible(id, actor);
        if (existing.status === 'published') {
            throw new common_1.BadRequestException('published hearing reports cannot be deleted');
        }
        await this.prisma.hearingReport.delete({ where: { id } });
        await this.audit.logDelete('HearingReport', id, userId, { caseId: existing.caseId });
        return { deleted: true };
    }
    async loadAccessible(id, actor) {
        const { userId, role } = this.portal.requireActor(actor);
        const report = await this.prisma.hearingReport.findUnique({ where: { id }, select: reportSelect });
        if (!report)
            throw new common_1.NotFoundException('hearing report not found');
        await this.portal.assertCaseAccess({ userId, role, caseId: report.caseId });
        return report;
    }
    assertAuthorRole(role) {
        if (role !== 'admin' && role !== 'lawyer') {
            throw new common_1.ForbiddenException('only admins and the assigned lawyer can write hearing reports');
        }
    }
    parseDate(raw, field) {
        if (raw === undefined || raw === null || raw === '')
            return null;
        const d = new Date(raw);
        if (Number.isNaN(d.getTime()))
            throw new common_1.BadRequestException(`${field} must be a valid date`);
        return d;
    }
};
exports.HearingReportsService = HearingReportsService;
exports.HearingReportsService = HearingReportsService = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [prisma_service_1.PrismaService,
        audit_service_1.AuditService,
        notifications_service_1.NotificationsService,
        portal_scope_service_1.PortalScopeService])
], HearingReportsService);
