import { Logger } from '@nestjs/common';
import { ChannelAdapter, EXTERNAL_CHANNELS, ExternalChannel } from './channel.types';
import { LogChannelAdapter } from './log-channel.adapter';

const logger = new Logger('MessagingConfig');

/**
 * Provider per channel from env, e.g. MESSAGING_EMAIL_PROVIDER=log.
 *   log       write to the server log, record the delivery (default)
 *   disabled  never use this channel
 * Real providers are added here once chosen.
 */
export function createChannelAdapter(channel: ExternalChannel): ChannelAdapter | null {
  const key = `MESSAGING_${channel.toUpperCase()}_PROVIDER`;
  const provider = (process.env[key] ?? 'log').trim().toLowerCase();

  switch (provider) {
    case 'log':
      return new LogChannelAdapter(channel);
    case 'disabled':
    case 'off':
    case 'none':
      return null;
    default:
      logger.warn(`${key}="${provider}" is not a known provider; channel disabled`);
      return null;
  }
}

export function createChannelAdapters(): Map<ExternalChannel, ChannelAdapter> {
  const adapters = new Map<ExternalChannel, ChannelAdapter>();
  for (const channel of EXTERNAL_CHANNELS) {
    const adapter = createChannelAdapter(channel);
    if (adapter) adapters.set(channel, adapter);
  }
  return adapters;
}

/** Public app URL used to build links in outbound messages (optional). */
export function appPublicUrl(): string | undefined {
  const raw = process.env.APP_PUBLIC_URL?.trim();
  return raw ? raw.replace(/\/+$/, '') : undefined;
}
