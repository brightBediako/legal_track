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
var ReminderService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.ReminderService = void 0;
const common_1 = require("@nestjs/common");
const schedule_1 = require("@nestjs/schedule");
const client_1 = require("@prisma/client");
const prisma_service_1 = require("../../database/prisma.service");
const notifications_service_1 = require("../notifications/notifications.service");
const hearing_report_rules_1 = require("../hearing-reports/hearing-report-rules");
const reminder_rules_1 = require("./reminder-rules");
const OPEN_STATUSES = ['open', 'pending'];
let ReminderService = ReminderService_1 = class ReminderService {
    constructor(prisma, notifications) {
        this.prisma = prisma;
        this.notifications = notifications;
        this.logger = new common_1.Logger(ReminderService_1.name);
        this.running = false;
    }
    async scheduledRun() {
        if (this.running)
            return;
        this.running = true;
        try {
            const result = await this.run();
            const total = Object.values(result).reduce((a, b) => a + b, 0);
            if (total > 0)
                this.logger.log(`Reminders sent: ${JSON.stringify(result)}`);
        }
        catch (err) {
            this.logger.error(`Reminder run failed: ${err instanceof Error ? err.message : err}`);
        }
        finally {
            this.running = false;
        }
    }
    async run(options = {}) {
        const now = options.now ?? new Date();
        const settings = await this.prisma.systemSettings.findUnique({ where: { id: 'default' } });
        const result = { court_date: 0, appointment: 0, stale_case: 0, client_update: 0 };
        if (settings && !settings.remindersEnabled)
            return result;
        const cfg = {
            timezone: settings?.timezone ?? 'Africa/Accra',
            courtDays: settings?.courtDateReminderDays?.length ? settings.courtDateReminderDays : [7, 1],
            appointmentHours: settings?.appointmentReminderHours ?? 24,
            staleDays: settings?.staleCaseDays ?? 14,
            frequency: (0, reminder_rules_1.normalizeFrequency)(settings?.clientUpdateFrequency),
        };
        const caseFilter = options.caseIds ? { id: { in: options.caseIds } } : {};
        result.court_date = await this.courtDateReminders(now, cfg, caseFilter);
        result.appointment = await this.appointmentReminders(now, cfg, options.caseIds);
        result.stale_case = await this.staleCaseReminders(now, cfg, caseFilter);
        result.client_update = await this.clientUpdates(now, cfg, caseFilter);
        return result;
    }
    async courtDateReminders(now, cfg, caseFilter) {
        const horizon = new Date(now.getTime() + Math.max(...cfg.courtDays) * reminder_rules_1.DAY_MS);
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
            const offset = (0, reminder_rules_1.dueCourtDateOffset)(now, c.courtDate, cfg.courtDays);
            if (offset === null)
                continue;
            const when = (0, reminder_rules_1.relativeDays)(now, c.courtDate);
            const date = (0, reminder_rules_1.formatDate)(c.courtDate, cfg.timezone);
            for (const userId of this.caseRecipients(c)) {
                const ok = await this.send({
                    kind: 'court_date',
                    key: `court_date:${c.id}:${c.courtDate.toISOString()}:${offset}d:${userId}`,
                    entityId: c.id,
                    userId,
                    title: `Court date ${when}: ${c.title}`,
                    body: `The hearing is scheduled for ${date}.`,
                    href: `/cases/${c.id}`,
                });
                if (ok)
                    sent += 1;
            }
        }
        return sent;
    }
    async appointmentReminders(now, cfg, caseIds) {
        if (cfg.appointmentHours <= 0)
            return 0;
        const horizon = new Date(now.getTime() + cfg.appointmentHours * reminder_rules_1.HOUR_MS);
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
            const recipients = new Set();
            if (client?.isActive && client.portalUser)
                recipients.add(client.portalUser.id);
            if (a.case?.assigneeId)
                recipients.add(a.case.assigneeId);
            if (a.createdById)
                recipients.add(a.createdById);
            const when = (0, reminder_rules_1.formatDate)(a.startsAt, cfg.timezone, true);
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
                if (ok)
                    sent += 1;
            }
        }
        return sent;
    }
    async staleCaseReminders(now, cfg, caseFilter) {
        if (cfg.staleDays <= 0)
            return 0;
        const cutoff = new Date(now.getTime() - cfg.staleDays * reminder_rules_1.DAY_MS);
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
        let admins = null;
        let sent = 0;
        for (const c of cases) {
            const lastActivity = new Date(Math.max(c.updatedAt.getTime(), c.timelineEvents[0]?.createdAt.getTime() ?? 0));
            if (lastActivity >= cutoff)
                continue;
            let recipients;
            if (c.assigneeId) {
                recipients = [c.assigneeId];
            }
            else {
                admins ?? (admins = (await this.prisma.user.findMany({ where: { role: 'admin' }, select: { id: true } })).map((u) => u.id));
                recipients = admins;
            }
            const bucket = (0, reminder_rules_1.staleBucket)(now, cfg.staleDays);
            for (const userId of recipients) {
                const ok = await this.send({
                    kind: 'stale_case',
                    key: `stale_case:${c.id}:${bucket}:${userId}`,
                    entityId: c.id,
                    userId,
                    title: `No activity for ${cfg.staleDays}+ days: ${c.title}`,
                    body: `Last activity ${(0, reminder_rules_1.formatDate)(lastActivity, cfg.timezone)}${c.assigneeId ? '' : ' (no lawyer assigned)'}. Add an update or hearing report.`,
                    href: `/cases/${c.id}`,
                });
                if (ok)
                    sent += 1;
            }
        }
        return sent;
    }
    async clientUpdates(now, cfg, caseFilter) {
        const period = (0, reminder_rules_1.clientUpdatePeriod)(now, cfg.frequency);
        if (!period)
            return 0;
        const cases = await this.prisma.case.findMany({
            where: {
                ...caseFilter,
                status: { in: OPEN_STATUSES },
                createdAt: { lt: new Date(now.getTime() - reminder_rules_1.DAY_MS) },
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
            if (!userId)
                continue;
            const nextCourt = c.courtDate && c.courtDate > now ? (0, reminder_rules_1.formatDate)(c.courtDate, cfg.timezone) : 'not scheduled';
            const ok = await this.send({
                kind: 'client_update',
                key: `client_update:${c.id}:${period}:${userId}`,
                entityId: c.id,
                userId,
                title: `Case update: ${c.title}`,
                body: this.clientUpdateBody(c, nextCourt, cfg.timezone),
                href: `/cases/${c.id}`,
            });
            if (ok)
                sent += 1;
        }
        return sent;
    }
    clientUpdateBody(c, nextCourt, timezone) {
        const parts = [
            `Status: ${c.status}.`,
            `Next court date: ${nextCourt}.`,
            `Shared documents: ${c._count.documents}.`,
        ];
        const latest = c.hearingReports[0];
        if (latest) {
            parts.push(`Latest hearing (${(0, reminder_rules_1.formatDate)(latest.hearingDate, timezone)}): ${(0, hearing_report_rules_1.summarize)(latest.outcome, 120)}`);
        }
        return parts.join(' ');
    }
    caseRecipients(c) {
        const ids = new Set();
        if (c.assigneeId)
            ids.add(c.assigneeId);
        if (c.client?.isActive && c.client.portalUser)
            ids.add(c.client.portalUser.id);
        return [...ids];
    }
    async send(input) {
        try {
            await this.prisma.reminderLog.create({
                data: { key: input.key, kind: input.kind, entityId: input.entityId, userId: input.userId },
            });
        }
        catch (err) {
            if (err instanceof client_1.Prisma.PrismaClientKnownRequestError && err.code === 'P2002')
                return false;
            throw err;
        }
        await this.notifications.notifyUser({
            userId: input.userId,
            title: input.title,
            body: input.body,
            type: 'reminder',
            entity: input.kind === 'appointment' ? 'Appointment' : 'Case',
            entityId: input.entityId,
            href: input.href,
        }, { external: true, context: `reminder:${input.key}` });
        return true;
    }
};
exports.ReminderService = ReminderService;
__decorate([
    (0, schedule_1.Cron)(schedule_1.CronExpression.EVERY_30_MINUTES, {
        name: 'reminders',
        disabled: process.env.REMINDERS_CRON_DISABLED === 'true',
    }),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", Promise)
], ReminderService.prototype, "scheduledRun", null);
exports.ReminderService = ReminderService = ReminderService_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [prisma_service_1.PrismaService,
        notifications_service_1.NotificationsService])
], ReminderService);
