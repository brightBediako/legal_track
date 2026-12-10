export const HEARING_REPORT_STATUSES = ['draft', 'published'] as const;
export type HearingReportStatus = (typeof HEARING_REPORT_STATUSES)[number];

/** Fields that stay editable after a report is published (client-facing text is frozen). */
export const POST_PUBLISH_EDITABLE_FIELDS = ['internalNotes'] as const;

/** Client portal view: drop staff-only notes. */
export function toClientReport<T extends { internalNotes?: string | null }>(report: T) {
  const { internalNotes: _internal, ...rest } = report;
  return rest;
}

/**
 * Returns the fields that may not be changed on a report in this status
 * (empty = the update is allowed).
 */
export function lockedFields(status: string, fields: string[]): string[] {
  if (status !== 'published') return [];
  const allowed = new Set<string>(POST_PUBLISH_EDITABLE_FIELDS);
  return fields.filter((f) => !allowed.has(f));
}

/** Short one-line summary used in notifications. */
export function summarize(text: string, max = 160): string {
  const flat = text.replace(/\s+/g, ' ').trim();
  return flat.length > max ? `${flat.slice(0, max - 1).trimEnd()}…` : flat;
}
