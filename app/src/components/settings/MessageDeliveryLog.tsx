'use client';

import { useEffect, useState } from 'react';
import { apiGet } from '../../lib/api';

type Delivery = {
  id: string;
  channel: string;
  provider: string;
  recipient: string;
  subject: string | null;
  status: 'sent' | 'failed' | 'skipped';
  error: string | null;
  context: string | null;
  createdAt: string;
  user: { id: string; name: string | null; email: string; role: string } | null;
};

type ChannelInfo = { channel: string; provider: string };

const STATUS_CLASS: Record<Delivery['status'], string> = {
  sent: 'app-status-active',
  failed: 'app-status-cancelled',
  skipped: 'app-status-inactive',
};

/** Admin view of outbound email / SMS / WhatsApp attempts (GET /messaging/deliveries). */
export function MessageDeliveryLog() {
  const [rows, setRows] = useState<Delivery[]>([]);
  const [channels, setChannels] = useState<ChannelInfo[]>([]);
  const [channel, setChannel] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    apiGet<ChannelInfo[]>('/messaging/channels').then(setChannels).catch(() => setChannels([]));
  }, []);

  useEffect(() => {
    apiGet<Delivery[]>(`/messaging/deliveries?limit=50${channel ? `&channel=${channel}` : ''}`)
      .then(setRows)
      .catch((e) => setError(e instanceof Error ? e.message : 'Failed to load deliveries'))
      .finally(() => setLoading(false));
  }, [channel]);

  const usingLogProvider = channels.some((c) => c.provider === 'log');

  return (
    <section className="app-panel mt-6">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="app-section-title">Message delivery log</h2>
          <p className="mt-1 app-help">
            Email, SMS and WhatsApp attempts. Channels:{' '}
            {channels.length === 0
              ? 'none configured'
              : channels.map((c) => `${c.channel} (${c.provider})`).join(', ')}
          </p>
        </div>
        <select
          className="app-select w-40"
          value={channel}
          onChange={(e) => {
            setLoading(true);
            setError(null);
            setChannel(e.target.value);
          }}
        >
          <option value="">All channels</option>
          <option value="email">Email</option>
          <option value="sms">SMS</option>
          <option value="whatsapp">WhatsApp</option>
        </select>
      </div>

      {usingLogProvider ? (
        <p className="app-alert-info mb-4">
          No delivery provider is configured yet: messages marked “log” are recorded here but not
          actually sent.
        </p>
      ) : null}

      {error ? <p className="app-alert-error mb-4">{error}</p> : null}

      <div className="app-table-wrap">
        <table className="app-table">
          <thead>
            <tr>
              <th>When</th>
              <th>Channel</th>
              <th>Recipient</th>
              <th>Message</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={5} className="text-slate-500">
                  Loading…
                </td>
              </tr>
            ) : rows.length === 0 ? (
              <tr>
                <td colSpan={5} className="text-slate-500">
                  No messages yet.
                </td>
              </tr>
            ) : (
              rows.map((r) => (
                <tr key={r.id}>
                  <td className="whitespace-nowrap">{new Date(r.createdAt).toLocaleString()}</td>
                  <td className="capitalize">
                    {r.channel}
                    <span className="ml-1 app-help">({r.provider})</span>
                  </td>
                  <td>
                    <div>{r.user?.name || r.user?.email || '—'}</div>
                    <div className="app-help">{r.recipient || '—'}</div>
                  </td>
                  <td>{r.subject}</td>
                  <td>
                    <span className={`app-status ${STATUS_CLASS[r.status] ?? ''}`}>{r.status}</span>
                    {r.error ? <div className="mt-1 app-help">{r.error}</div> : null}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
