'use client';

import { useEffect, useState } from 'react';
import { apiGet, apiPatch } from '../../lib/api';

type Preferences = {
  notifyEmail: boolean;
  notifySms: boolean;
  notifyWhatsapp: boolean;
  email: string;
  phone: string | null;
};

type ChannelKey = 'notifyEmail' | 'notifySms' | 'notifyWhatsapp';

const CHANNELS: { key: ChannelKey; label: string; needsPhone: boolean }[] = [
  { key: 'notifyEmail', label: 'Email', needsPhone: false },
  { key: 'notifySms', label: 'SMS', needsPhone: true },
  { key: 'notifyWhatsapp', label: 'WhatsApp', needsPhone: true },
];

/** Lets the signed-in user choose external channels for reminders and alerts. */
export function ReminderPreferences() {
  const [prefs, setPrefs] = useState<Preferences | null>(null);
  const [savingKey, setSavingKey] = useState<ChannelKey | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    apiGet<Preferences>('/users/me/preferences')
      .then(setPrefs)
      .catch((e) => setError(e instanceof Error ? e.message : 'Failed to load preferences'));
  }, []);

  async function toggle(key: ChannelKey, value: boolean) {
    if (!prefs) return;
    setError(null);
    setSavingKey(key);
    try {
      const updated = await apiPatch<Preferences>('/users/me/preferences', { [key]: value });
      setPrefs(updated);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to save preference');
    } finally {
      setSavingKey(null);
    }
  }

  return (
    <section className="app-panel mt-6 flex max-w-xl flex-col gap-4">
      <div>
        <h2 className="app-section-title">Reminder channels</h2>
        <p className="mt-1 app-help">
          Reminders and case updates always appear in your in-app notifications. Choose where else
          you want to receive them.
        </p>
      </div>

      {!prefs && !error ? <p className="text-sm text-slate-500">Loading…</p> : null}

      {prefs
        ? CHANNELS.map(({ key, label, needsPhone }) => {
            const missingPhone = needsPhone && !prefs.phone;
            return (
              <label key={key} className="flex items-start gap-2">
                <input
                  type="checkbox"
                  className="mt-0.5 size-4 rounded border-slate-300"
                  checked={prefs[key]}
                  disabled={savingKey !== null || (missingPhone && !prefs[key])}
                  onChange={(e) => toggle(key, e.target.checked)}
                />
                <span className="flex flex-col">
                  <span className="app-label">{label}</span>
                  <span className="app-help">
                    {missingPhone
                      ? 'Add a phone number to your profile to use this channel.'
                      : needsPhone
                        ? `Sent to ${prefs.phone}`
                        : `Sent to ${prefs.email}`}
                  </span>
                </span>
              </label>
            );
          })
        : null}

      {error ? <p className="app-alert-error">{error}</p> : null}
    </section>
  );
}
