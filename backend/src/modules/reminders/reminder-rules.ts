/** Pure timing rules for ReminderService (unit-tested in reminder-rules.spec.ts). */

export const DAY_MS = 24 * 60 * 60 * 1000;
export const HOUR_MS = 60 * 60 * 1000;

export type ClientUpdateFrequency = 'off' | 'weekly' | 'monthly';

/**
 * Which "N days before" reminder is due for a court date, or null.
 * Picks the smallest configured offset that has been reached, so a case added
 * 12 hours before court gets only the 1-day reminder, not 7-day and 1-day at once.
 */
export function dueCourtDateOffset(now: Date, courtDate: Date, offsetsDays: number[]): number | null {
  const remaining = courtDate.getTime() - now.getTime();
  if (remaining <= 0) return null;
  const reached = offsetsDays
    .filter((d) => Number.isFinite(d) && d > 0)
    .filter((d) => remaining <= d * DAY_MS);
  return reached.length ? Math.min(...reached) : null;
}

/** "tomorrow" / "in 3 days" / "today" for a future date. */
export function relativeDays(now: Date, target: Date): string {
  const days = Math.ceil((target.getTime() - now.getTime()) / DAY_MS);
  if (days <= 0) return 'today';
  if (days === 1) return 'tomorrow';
  return `in ${days} days`;
}

/** Period id used so client updates go out once per week / month. */
export function clientUpdatePeriod(now: Date, frequency: ClientUpdateFrequency): string | null {
  if (frequency === 'monthly') {
    return `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
  }
  if (frequency === 'weekly') {
    // ISO week number (weeks start Monday, week 1 contains Jan 4th).
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
    const dayNum = d.getUTCDay() || 7;
    d.setUTCDate(d.getUTCDate() + 4 - dayNum);
    const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
    const week = Math.ceil(((d.getTime() - yearStart.getTime()) / DAY_MS + 1) / 7);
    return `${d.getUTCFullYear()}-W${String(week).padStart(2, '0')}`;
  }
  return null;
}

/** Stale-case nudges repeat once every `days` while the case stays inactive. */
export function staleBucket(now: Date, days: number): number {
  return Math.floor(now.getTime() / (days * DAY_MS));
}

export function formatDate(date: Date, timeZone: string, withTime = false): string {
  try {
    return new Intl.DateTimeFormat('en-GB', {
      timeZone,
      dateStyle: 'medium',
      ...(withTime ? { timeStyle: 'short' as const } : {}),
    }).format(date);
  } catch {
    // Unknown timezone in settings: fall back to UTC rather than failing the run.
    return new Intl.DateTimeFormat('en-GB', {
      timeZone: 'UTC',
      dateStyle: 'medium',
      ...(withTime ? { timeStyle: 'short' as const } : {}),
    }).format(date);
  }
}

export function normalizeFrequency(raw: string | null | undefined): ClientUpdateFrequency {
  return raw === 'monthly' || raw === 'off' ? raw : 'weekly';
}
