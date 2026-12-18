import {
  DAY_MS,
  clientUpdatePeriod,
  dueCourtDateOffset,
  formatDate,
  normalizeFrequency,
  relativeDays,
  staleBucket,
} from './reminder-rules';

const now = new Date('2026-12-10T09:00:00Z');
const inDays = (d: number) => new Date(now.getTime() + d * DAY_MS);

describe('dueCourtDateOffset', () => {
  it('returns null when no offset has been reached yet', () => {
    expect(dueCourtDateOffset(now, inDays(10), [7, 1])).toBeNull();
  });

  it('picks the 7-day reminder when 3 days remain', () => {
    expect(dueCourtDateOffset(now, inDays(3), [7, 1])).toBe(7);
  });

  it('picks only the smallest reached offset (no double reminders)', () => {
    expect(dueCourtDateOffset(now, inDays(0.5), [7, 1])).toBe(1);
  });

  it('ignores past dates and invalid offsets', () => {
    expect(dueCourtDateOffset(now, inDays(-1), [7, 1])).toBeNull();
    expect(dueCourtDateOffset(now, inDays(2), [0, -3, NaN, 7])).toBe(7);
  });
});

describe('relativeDays', () => {
  it.each([
    [0.4, 'tomorrow'],
    [1, 'tomorrow'],
    [3, 'in 3 days'],
    [-1, 'today'],
  ])('%d days -> %s', (d, expected) => {
    expect(relativeDays(now, inDays(d))).toBe(expected);
  });
});

describe('clientUpdatePeriod', () => {
  it('uses ISO weeks for weekly updates', () => {
    expect(clientUpdatePeriod(new Date('2026-12-10T00:00:00Z'), 'weekly')).toBe('2026-W50');
    // Jan 1st 2027 is a Friday, so it still belongs to the last ISO week of 2026.
    expect(clientUpdatePeriod(new Date('2027-01-01T00:00:00Z'), 'weekly')).toBe('2026-W53');
  });

  it('uses calendar months for monthly updates and null when off', () => {
    expect(clientUpdatePeriod(now, 'monthly')).toBe('2026-12');
    expect(clientUpdatePeriod(now, 'off')).toBeNull();
  });
});

describe('helpers', () => {
  it('staleBucket changes once per period', () => {
    const later = new Date(now.getTime() + 14 * DAY_MS);
    expect(staleBucket(later, 14)).toBe(staleBucket(now, 14) + 1);
  });

  it('formats dates in the firm timezone and survives a bad timezone', () => {
    expect(formatDate(new Date('2026-12-10T23:30:00Z'), 'Africa/Accra')).toBe('10 Dec 2026');
    expect(formatDate(new Date('2026-12-10T23:30:00Z'), 'Pacific/Kiritimati')).toBe('11 Dec 2026');
    expect(formatDate(now, 'Not/AZone')).toBe('10 Dec 2026');
  });

  it('normalizes unknown frequencies to weekly', () => {
    expect(normalizeFrequency('monthly')).toBe('monthly');
    expect(normalizeFrequency('off')).toBe('off');
    expect(normalizeFrequency('daily')).toBe('weekly');
    expect(normalizeFrequency(undefined)).toBe('weekly');
  });
});
