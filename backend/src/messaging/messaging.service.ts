import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';
import { ChannelAdapter, ExternalChannel } from './channel.types';
import { appPublicUrl, createChannelAdapters } from './messaging.config';

export type ExternalMessage = {
  title: string;
  body?: string;
  /** App-relative link, e.g. /cases/123 */
  href?: string;
  /** Recorded on each delivery to say what triggered it. */
  context?: string;
};

type Recipient = {
  id: string;
  email: string;
  phone: string | null;
  notifyEmail: boolean;
  notifySms: boolean;
  notifyWhatsapp: boolean;
};

@Injectable()
export class MessagingService {
  private readonly logger = new Logger(MessagingService.name);
  private readonly adapters: Map<ExternalChannel, ChannelAdapter>;

  constructor(private readonly prisma: PrismaService) {
    this.adapters = createChannelAdapters();
  }

  /** Channels that have a provider configured (for settings/diagnostics). */
  configuredChannels() {
    return [...this.adapters.values()].map((a) => ({ channel: a.channel, provider: a.provider }));
  }

  /**
   * Send to every external channel the user has opted into and that has a
   * provider. Never throws: failures are recorded as MessageDelivery rows.
   */
  async sendToUser(userId: string, message: ExternalMessage) {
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
      if (!user) return [];

      const results = [];
      for (const channel of this.channelsFor(user)) {
        results.push(await this.deliver(user, channel, message));
      }
      return results;
    } catch (err) {
      this.logger.warn(
        `External delivery to user ${userId} failed: ${err instanceof Error ? err.message : 'unknown'}`,
      );
      return [];
    }
  }

  private channelsFor(user: Recipient): ExternalChannel[] {
    const wanted: ExternalChannel[] = [];
    if (user.notifyEmail) wanted.push('email');
    if (user.notifySms) wanted.push('sms');
    if (user.notifyWhatsapp) wanted.push('whatsapp');
    return wanted.filter((c) => this.adapters.has(c));
  }

  private async deliver(user: Recipient, channel: ExternalChannel, message: ExternalMessage) {
    const adapter = this.adapters.get(channel)!;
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
    } catch (err) {
      const error = err instanceof Error ? err.message : 'unknown error';
      this.logger.warn(`${channel} delivery to ${to} failed: ${error}`);
      return this.prisma.messageDelivery.create({ data: { ...base, status: 'failed', error } });
    }
  }

  private compose(message: ExternalMessage, channel: ExternalChannel) {
    const base = appPublicUrl();
    const link = message.href && base ? `${base}${message.href}` : undefined;
    const parts =
      channel === 'email'
        ? [message.title, message.body, link ? `Open in LegalTrack: ${link}` : undefined]
        : // SMS / WhatsApp: keep it short.
          [`LegalTrack: ${message.title}`, message.body, link];
    return parts.filter(Boolean).join(channel === 'email' ? '\n\n' : '\n');
  }

  async listDeliveries(query: { limit?: number; channel?: string; status?: string }) {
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
}
