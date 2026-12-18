import { lockedFields, summarize, toClientReport } from './hearing-report-rules';

describe('hearing report rules', () => {
  it('strips internal notes from the client view', () => {
    const view = toClientReport({ id: 'r1', outcome: 'Adjourned', internalNotes: 'judge hostile' });
    expect(view).toEqual({ id: 'r1', outcome: 'Adjourned' });
    expect('internalNotes' in view).toBe(false);
  });

  it('lets drafts change any field', () => {
    expect(lockedFields('draft', ['outcome', 'hearingDate', 'internalNotes'])).toEqual([]);
  });

  it('freezes client-facing fields once published', () => {
    expect(lockedFields('published', ['internalNotes'])).toEqual([]);
    expect(lockedFields('published', ['outcome', 'internalNotes', 'nextSteps'])).toEqual([
      'outcome',
      'nextSteps',
    ]);
  });

  it('summarizes long text on one line', () => {
    expect(summarize('  short\n text ')).toBe('short text');
    const long = summarize('word '.repeat(100), 20);
    expect(long.length).toBeLessThanOrEqual(20);
    expect(long.endsWith('…')).toBe(true);
  });
});
