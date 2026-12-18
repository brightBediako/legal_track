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
var MessagingService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.MessagingService = void 0;
const common_1 = require("@nestjs/common");
const prisma_service_1 = require("../database/prisma.service");
const messaging_config_1 = require("./messaging.config");
let MessagingService = MessagingService_1 = class MessagingService {
    constructor(prisma) {
        this.prisma = prisma;
        this.logger = new common_1.Logger(MessagingService_1.name);
        this.adapters = (0, messaging_config_1.createChannelAdapters)();
    }
    configuredChannels() {
        return [...this.adapters.values()].map((a) => ({ channel: a.channel, provider: a.provider }));
    }
    async sendToUser(userId, message) {
        try {
            const user = await this.prisma.user.findUnique({
                where: { id: userId },
                select: {
                    id: true,
                    email: true,
                    phone: true,
                    notifyEmail: true,
                    notifySms: true,
                    notifyWhatsapp: true,
                },
            });
            if (!user)
                return [];
            const results = [];
            for (const channel of this.channelsFor(user)) {
                results.push(await this.deliver(user, channel, message));
            }
            return results;
        }
        catch (err) {
            this.logger.warn(`External delivery to user ${userId} failed: ${err instanceof Error ? err.message : 'unknown'}`);
            return [];
        }
    }
    channelsFor(user) {
        const wanted = [];
        if (user.notifyEmail)
            wanted.push('email');
        if (user.notifySms)
            wanted.push('sms');
        if (user.notifyWhatsapp)
            wanted.push('whatsapp');
        return wanted.filter((c) => this.adapters.has(c));
    }
    async deliver(user, channel, message) {
        const adapter = this.adapters.get(channel);
        const to = channel === 'email' ? user.email : user.phone?.trim() || null;
        const text = this.compose(message, channel);
        const base = {
            userId: user.id,
            channel,
            provider: adapter.provider,
            recipient: to ?? '',
            subject: message.title,
            body: text,
            context: message.context,
        };
        if (!to) {
            return this.prisma.messageDelivery.create({
                data: { ...base, status: 'skipped', error: 'no phone number on file' },
            });
        }
        try {
            const res = await adapter.send({ to, subject: message.title, text });
            return this.prisma.messageDelivery.create({
                data: { ...base, status: 'sent', providerMessageId: res.providerMessageId },
            });
        }
        catch (err) {
            const error = err instanceof Error ? err.message : 'unknown error';
            this.logger.warn(`${channel} delivery to ${to} failed: ${error}`);
            return this.prisma.messageDelivery.create({ data: { ...base, status: 'failed', error } });
        }
    }
    compose(message, channel) {
        const base = (0, messaging_config_1.appPublicUrl)();
        const link = message.href && base ? `${base}${message.href}` : undefined;
        const parts = channel === 'email'
            ? [message.title, message.body, link ? `Open in LegalTrack: ${link}` : undefined]
            :
                [`LegalTrack: ${message.title}`, message.body, link];
        return parts.filter(Boolean).join(channel === 'email' ? '\n\n' : '\n');
    }
    async listDeliveries(query) {
        const take = Math.min(Math.max(query.limit ?? 50, 1), 200);
        return this.prisma.messageDelivery.findMany({
            where: {
                ...(query.channel ? { channel: query.channel } : {}),
                ...(query.status ? { status: query.status } : {}),
            },
            orderBy: { createdAt: 'desc' },
            take,
            select: {
                id: true,
                channel: true,
                provider: true,
                recipient: true,
                subject: true,
                status: true,
                error: true,
                context: true,
                createdAt: true,
                user: { select: { id: true, name: true, email: true, role: true } },
            },
        });
    }
};
exports.MessagingService = MessagingService;
exports.MessagingService = MessagingService = MessagingService_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [prisma_service_1.PrismaService])
], MessagingService);
