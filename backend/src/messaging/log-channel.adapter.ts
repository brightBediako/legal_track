import { Logger } from '@nestjs/common';
import { ChannelAdapter, ExternalChannel, OutboundMessage, SendResult } from './channel.types';

/**
 * Default adapter until real providers are chosen: writes the message to the
 * server log instead of sending it. Deliveries are still recorded, so the
 * reminder pipeline can be exercised end to end.
 */
export class LogChannelAdapter implements ChannelAdapter {
  readonly provider = 'log';
  private readonly logger: Logger;

  constructor(readonly channel: ExternalChannel) {
    this.logger = new Logger(`Messaging:${channel}`);
  }

  async send(message: OutboundMessage): Promise<SendResult> {
    this.logger.log(`[not sent: log provider] to=${message.to} subject="${message.subject}"`);
    return {};
  }
}
