export const EXTERNAL_CHANNELS = ['email', 'sms', 'whatsapp'] as const;
export type ExternalChannel = (typeof EXTERNAL_CHANNELS)[number];

export type OutboundMessage = {
  /** Email address for `email`, phone number for `sms` / `whatsapp`. */
  to: string;
  subject: string;
  /** Plain text; adapters may render it however their channel needs. */
  text: string;
};

export type SendResult = { providerMessageId?: string };

/**
 * One delivery provider for one channel. To add a real provider (e.g. an SMTP
 * service, an SMS gateway or the WhatsApp Business API), implement this and
 * register it in `createChannelAdapter()` in messaging.config.ts.
 */
export interface ChannelAdapter {
  readonly channel: ExternalChannel;
  /** Stored on each MessageDelivery row, e.g. "log". */
  readonly provider: string;
  send(message: OutboundMessage): Promise<SendResult>;
}
