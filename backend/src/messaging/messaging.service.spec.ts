import { MessagingService } from './messaging.service';
import { createChannelAdapter } from './messaging.config';

function makePrisma(user: Record<string, unknown> | null) {
  return {
    user: { findUnique: jest.fn().mockResolvedValue(user) },
    messageDelivery: { create: jest.fn(({ data }) => Promise.resolve(data)) },
  };
}

const baseUser = {
  id: 'u1',
  email: 'client@example.com',
  phone: '0244000000',
  notifyEmail: true,
  notifySms: false,
  notifyWhatsapp: false,
};

describe('messaging config', () => {
  afterEach(() => {
    delete process.env.MESSAGING_SMS_PROVIDER;
  });

  it('defaults every channel to the log provider', () => {
    expect(createChannelAdapter('email')?.provider).toBe('log');
    expect(createChannelAdapter('whatsapp')?.provider).toBe('log');
  });

  it('disables a channel explicitly or when the provider is unknown', () => {
    process.env.MESSAGING_SMS_PROVIDER = 'disabled';
    expect(createChannelAdapter('sms')).toBeNull();
    process.env.MESSAGING_SMS_PROVIDER = 'not-a-provider';
    expect(createChannelAdapter('sms')).toBeNull();
  });
});

describe('MessagingService', () => {
  it('sends only on channels the user opted into', async () => {
    const prisma = makePrisma({ ...baseUser, notifyWhatsapp: true });
    const service = new MessagingService(prisma as never);
    const rows = await service.sendToUser('u1', { title: 'Court date tomorrow', context: 'test' });

    expect(rows.map((r) => (r as { channel: string }).channel)).toEqual(['email', 'whatsapp']);
    expect(rows).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ channel: 'email', recipient: 'client@example.com', status: 'sent', provider: 'log' }),
        expect.objectContaining({ channel: 'whatsapp', recipient: '0244000000', status: 'sent' }),
      ]),
    );
  });

  it('records a skipped delivery when a phone channel has no number', async () => {
    const prisma = makePrisma({ ...baseUser, phone: null, notifyEmail: false, notifySms: true });
    const rows = await new MessagingService(prisma as never).sendToUser('u1', { title: 'x' });
    expect(rows).toEqual([expect.objectContaining({ channel: 'sms', status: 'skipped' })]);
  });

  it('records a failed delivery instead of throwing when a provider errors', async () => {
    const prisma = makePrisma(baseUser);
    const service = new MessagingService(prisma as never);
    const adapter = (service as unknown as { adapters: Map<string, { send: jest.Mock }> }).adapters.get('email')!;
    adapter.send = jest.fn().mockRejectedValue(new Error('provider down'));

    const rows = await service.sendToUser('u1', { title: 'x' });
    expect(rows).toEqual([expect.objectContaining({ status: 'failed', error: 'provider down' })]);
  });

  it('includes an absolute link when APP_PUBLIC_URL is set', async () => {
    process.env.APP_PUBLIC_URL = 'https://app.example.com/';
    const prisma = makePrisma(baseUser);
    const [row] = await new MessagingService(prisma as never).sendToUser('u1', {
      title: 'Report published',
      href: '/cases/k1',
    });
    expect((row as { body: string }).body).toContain('https://app.example.com/cases/k1');
    delete process.env.APP_PUBLIC_URL;
  });

  it('returns nothing for an unknown user', async () => {
    const prisma = makePrisma(null);
    await expect(new MessagingService(prisma as never).sendToUser('nope', { title: 'x' })).resolves.toEqual([]);
    expect(prisma.messageDelivery.create).not.toHaveBeenCalled();
  });
});
