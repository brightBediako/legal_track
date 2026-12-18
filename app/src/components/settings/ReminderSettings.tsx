'use client';

import { useEffect, useState } from 'react';
import { apiGet, apiPatch, apiPost } from '../../lib/api';

type ReminderConfig = {
  remindersEnabled: boolean;
  courtDateReminderDays: number[];
  appointmentReminderHours: number;
  staleCaseDays: number;
  clientUpdateFrequency: 'off' | 'weekly' | 'monthly';
};

type RunResult = Record<'court_date' | 'appointment' | 'stale_case' | 'client_update', number>;

function parseDays(raw: string): number[] | null {
  const days = raw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
    .map(Number);
  if (days.length === 0 || days.some((d) => !Number.isInteger(d) || d < 1 || d > 365)) return null;
  return days;
}

/** Admin configuration for ReminderService (stored on SystemSettings). */
export function ReminderSettings() {
  const [config, setConfig] = useState<ReminderConfig | null>(null);
  const [courtDays, setCourtDays] = useState('');
  const [saving, setSaving] = useState(false);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    apiGet<ReminderConfig>('/settings')
      .then((s) => {
        setConfig(s);
        setCourtDays(s.courtDateReminderDays.join(', '));
      })
      .catch((e) => setError(e instanceof Error ? e.message : 'Failed to load settings'));
  }, []);

  async function onSave(e: React.SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!config) return;
    setError(null);
    setMessage(null);
    const days = parseDays(courtDays);
    if (!days) {
      setError('Court date reminders: enter whole days between 1 and 365, separated by commas.');
      return;
    }
    setSaving(true);
    try {
      const saved = await apiPatch<ReminderConfig>('/settings', {
        remindersEnabled: config.remindersEnabled,
        courtDateReminderDays: days,
        appointmentReminderHours: config.appointmentReminderHours,
        staleCaseDays: config.staleCaseDays,
        clientUpdateFrequency: config.clientUpdateFrequency,
      });
      setConfig(saved);
      setCourtDays(saved.courtDateReminderDays.join(', '));
      setMessage('Reminder settings saved.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save');
    } finally {
      setSaving(false);
    }
  }

  async function runNow() {
    setError(null);
    setMessage(null);
    setRunning(true);
    try {
      const r = await apiPost<RunResult>('/reminders/run', {});
      setMessage(
        `Sent: ${r.court_date} court date, ${r.appointment} appointment, ${r.stale_case} stale case, ${r.client_update} client update reminder(s).`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Reminder run failed');
    } finally {
      setRunning(false);
    }
  }

  const set = <K extends keyof ReminderConfig>(key: K, value: ReminderConfig[K]) =>
    setConfig((c) => (c ? { ...c, [key]: value } : c));

  return (
    <form onSubmit={onSave} className="app-panel mt-6 flex flex-col gap-4">
      <div>
        <h2 className="app-section-title">Automatic reminders</h2>
        <p className="mt-1 app-help">
          Checked every 30 minutes for open and pending cases. Each reminder is sent once, in-app
          and on each recipient&apos;s chosen channels (email / SMS / WhatsApp).
        </p>
      </div>

      {!config && !error ? <p className="text-sm text-slate-500">Loading…</p> : null}

      {config ? (
        <>
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              className="size-4 rounded border-slate-300"
              checked={config.remindersEnabled}
              onChange={(e) => set('remindersEnabled', e.target.checked)}
            />
            <span className="app-label">Send automatic reminders</span>
          </label>

          <div className="grid gap-4 sm:grid-cols-2">
            <label className="flex flex-col gap-2">
              <span className="app-label">Court date reminders (days before)</span>
              <input
                className="app-input"
                value={courtDays}
                onChange={(e) => setCourtDays(e.target.value)}
                placeholder="7, 1"
              />
              <span className="app-help">To the assigned lawyer and the client.</span>
            </label>

            <label className="flex flex-col gap-2">
              <span className="app-label">Appointment reminders (hours before)</span>
              <input
                type="number"
                min={0}
                max={168}
                className="app-input"
                value={config.appointmentReminderHours}
                onChange={(e) => set('appointmentReminderHours', Number(e.target.value))}
              />
              <span className="app-help">0 turns them off.</span>
            </label>

            <label className="flex flex-col gap-2">
              <span className="app-label">Stale case nudge (days without activity)</span>
              <input
                type="number"
                min={0}
                max={365}
                className="app-input"
                value={config.staleCaseDays}
                onChange={(e) => set('staleCaseDays', Number(e.target.value))}
              />
              <span className="app-help">To the assigned lawyer (admins if unassigned). 0 = off.</span>
            </label>

            <label className="flex flex-col gap-2">
              <span className="app-label">Periodic client update</span>
              <select
                className="app-select"
                value={config.clientUpdateFrequency}
                onChange={(e) =>
                  set('clientUpdateFrequency', e.target.value as ReminderConfig['clientUpdateFrequency'])
                }
              >
                <option value="weekly">Weekly</option>
                <option value="monthly">Monthly</option>
                <option value="off">Off</option>
              </select>
              <span className="app-help">Status summary for each open case, sent to the client.</span>
            </label>
          </div>
        </>
      ) : null}

      {error ? <p className="app-alert-error">{error}</p> : null}
      {message ? <p className="app-alert-success">{message}</p> : null}

      <div className="flex flex-wrap gap-2">
        <button type="submit" className="app-btn-primary" disabled={!config || saving}>
          {saving ? 'Saving…' : 'Save reminder settings'}
        </button>
        <button type="button" className="app-btn-muted" disabled={running} onClick={runNow}>
          {running ? 'Running…' : 'Run reminders now'}
        </button>
      </div>
    </form>
  );
}
