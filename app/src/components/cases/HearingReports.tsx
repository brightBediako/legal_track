'use client';

import { useEffect, useState } from 'react';
import { apiDelete, apiGet, apiPatch, apiPost } from '../../lib/api';

export type HearingReport = {
  id: string;
  caseId: string;
  hearingDate: string;
  outcome: string;
  nextSteps?: string | null;
  nextHearingDate?: string | null;
  /** Never returned to clients. */
  internalNotes?: string | null;
  status: 'draft' | 'published';
  publishedAt?: string | null;
  createdAt: string;
  author?: { id: string; name?: string | null; role: string } | null;
};

type FormState = {
  hearingDate: string;
  outcome: string;
  nextSteps: string;
  nextHearingDate: string;
  internalNotes: string;
};

const EMPTY_FORM: FormState = {
  hearingDate: '',
  outcome: '',
  nextSteps: '',
  nextHearingDate: '',
  internalNotes: '',
};

function toDateInput(value?: string | null) {
  if (!value) return '';
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? '' : d.toISOString().slice(0, 10);
}

function toIso(date: string) {
  return date ? new Date(`${date}T00:00:00`).toISOString() : undefined;
}

function formatDay(value?: string | null) {
  return value ? new Date(value).toLocaleDateString() : '—';
}

/**
 * Post-hearing reports on the case page. Admins and the assigned lawyer write and
 * publish; clerks read; clients see published reports only (without internal notes).
 * Publishing notifies the client and may move the case's court date to the next hearing.
 */
export function HearingReports({
  caseId,
  canWrite,
  isClient,
  onPublished,
}: {
  caseId: string;
  canWrite: boolean;
  isClient: boolean;
  /** Called after publishing, so the page can reload the court date and timeline. */
  onPublished?: () => void;
}) {
  const [reports, setReports] = useState<HearingReport[] | null>(null);
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    apiGet<HearingReport[]>(`/cases/${caseId}/hearing-reports`)
      .then(setReports)
      .catch((e) => setError(e instanceof Error ? e.message : 'Failed to load hearing reports'));
  }, [caseId]);

  const editing = editingId ? reports?.find((r) => r.id === editingId) : undefined;
  const publishedEdit = editing?.status === 'published';

  function startNew() {
    setEditingId(null);
    setForm(EMPTY_FORM);
    setShowForm(true);
    setError(null);
    setMessage(null);
  }

  function startEdit(r: HearingReport) {
    setEditingId(r.id);
    setForm({
      hearingDate: toDateInput(r.hearingDate),
      outcome: r.outcome,
      nextSteps: r.nextSteps ?? '',
      nextHearingDate: toDateInput(r.nextHearingDate),
      internalNotes: r.internalNotes ?? '',
    });
    setShowForm(true);
    setError(null);
    setMessage(null);
  }

  function closeForm() {
    setShowForm(false);
    setEditingId(null);
    setForm(EMPTY_FORM);
  }

  function upsert(report: HearingReport) {
    setReports((prev) => {
      const rest = (prev ?? []).filter((r) => r.id !== report.id);
      return [report, ...rest].sort(
        (a, b) => new Date(b.hearingDate).getTime() - new Date(a.hearingDate).getTime(),
      );
    });
  }

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      await action();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Request failed');
    } finally {
      setBusy(false);
    }
  }

  function save(publish: boolean) {
    void run(async () => {
      if (publishedEdit && editingId) {
        upsert(
          await apiPatch<HearingReport>(`/hearing-reports/${editingId}`, {
            internalNotes: form.internalNotes || null,
          }),
        );
        setMessage('Internal notes updated.');
        closeForm();
        return;
      }

      const fields = {
        hearingDate: toIso(form.hearingDate),
        outcome: form.outcome,
        nextSteps: form.nextSteps || (editingId ? null : undefined),
        nextHearingDate: toIso(form.nextHearingDate) ?? (editingId ? null : undefined),
        internalNotes: form.internalNotes || (editingId ? null : undefined),
      };

      let saved: HearingReport;
      if (editingId) {
        saved = await apiPatch<HearingReport>(`/hearing-reports/${editingId}`, fields);
        if (publish) saved = await apiPost<HearingReport>(`/hearing-reports/${editingId}/publish`, {});
      } else {
        saved = await apiPost<HearingReport>(`/cases/${caseId}/hearing-reports`, { ...fields, publish });
      }
      upsert(saved);
      setMessage(publish ? 'Report published. The client has been notified.' : 'Draft saved.');
      closeForm();
      if (publish) onPublished?.();
    });
  }

  function onPublish(r: HearingReport) {
    if (!window.confirm('Publish this report? The client will be notified and can read it on the portal.')) {
      return;
    }
    void run(async () => {
      upsert(await apiPost<HearingReport>(`/hearing-reports/${r.id}/publish`, {}));
      setMessage('Report published. The client has been notified.');
      onPublished?.();
    });
  }

  function onDelete(r: HearingReport) {
    if (!window.confirm('Delete this draft report?')) return;
    void run(async () => {
      await apiDelete(`/hearing-reports/${r.id}`);
      setReports((prev) => (prev ?? []).filter((x) => x.id !== r.id));
      if (editingId === r.id) closeForm();
      setMessage('Draft deleted.');
    });
  }

  const set = (key: keyof FormState, value: string) => setForm((f) => ({ ...f, [key]: value }));

  return (
    <section id="hearing-reports" className="app-panel mt-6 scroll-mt-6">
      <div className="mb-3 flex items-center justify-between gap-2">
        <div>
          <h2 className="app-section-title">Hearing reports</h2>
          <p className="mt-1 app-help">
            {isClient
              ? 'Reports from your legal team after each hearing.'
              : 'Published reports are visible to the client, who is notified. Internal notes stay staff-only.'}
          </p>
        </div>
        {canWrite && !showForm ? (
          <button type="button" className="app-btn-muted h-10 shrink-0 px-4" onClick={startNew}>
            New report
          </button>
        ) : null}
      </div>

      {error ? <p className="app-alert-error mb-3">{error}</p> : null}
      {message ? <p className="app-alert-success mb-3">{message}</p> : null}

      {showForm ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            save(false);
          }}
          className="mb-4 flex flex-col gap-4 rounded-lg border border-slate-200 p-4"
        >
          <h3 className="app-label">
            {publishedEdit ? 'Edit internal notes' : editingId ? 'Edit draft report' : 'New hearing report'}
          </h3>
          {publishedEdit ? (
            <p className="app-help">Published reports are final for the client; only internal notes can change.</p>
          ) : (
            <>
              <div className="grid gap-4 sm:grid-cols-2">
                <label className="flex flex-col gap-2">
                  <span className="app-label">Hearing date</span>
                  <input
                    type="date"
                    className="app-input"
                    value={form.hearingDate}
                    onChange={(e) => set('hearingDate', e.target.value)}
                    required
                  />
                </label>
                <label className="flex flex-col gap-2">
                  <span className="app-label">Next hearing date (optional)</span>
                  <input
                    type="date"
                    className="app-input"
                    value={form.nextHearingDate}
                    onChange={(e) => set('nextHearingDate', e.target.value)}
                  />
                  <span className="app-help">On publish, becomes the case&apos;s court date.</span>
                </label>
              </div>
              <label className="flex flex-col gap-2">
                <span className="app-label">Outcome (shared with client)</span>
                <textarea
                  className="app-textarea"
                  value={form.outcome}
                  onChange={(e) => set('outcome', e.target.value)}
                  placeholder="What happened at the hearing"
                  required
                />
              </label>
              <label className="flex flex-col gap-2">
                <span className="app-label">Next steps (shared with client, optional)</span>
                <textarea
                  className="app-textarea"
                  value={form.nextSteps}
                  onChange={(e) => set('nextSteps', e.target.value)}
                  placeholder="What happens next, and anything the client must do"
                />
              </label>
            </>
          )}
          <label className="flex flex-col gap-2">
            <span className="app-label">Internal notes (staff only, optional)</span>
            <textarea
              className="app-textarea"
              value={form.internalNotes}
              onChange={(e) => set('internalNotes', e.target.value)}
              placeholder="Never shown to the client"
            />
          </label>
          <div className="flex flex-wrap gap-2">
            {publishedEdit ? (
              <button type="submit" disabled={busy} className="app-btn-primary h-10 px-4">
                {busy ? 'Saving…' : 'Save notes'}
              </button>
            ) : (
              <>
                <button type="submit" disabled={busy} className="app-btn-muted h-10 px-4">
                  {busy ? 'Saving…' : 'Save draft'}
                </button>
                <button
                  type="button"
                  disabled={busy}
                  className="app-btn-primary h-10 px-4"
                  onClick={(e) => {
                    const formEl = e.currentTarget.form;
                    if (formEl && !formEl.reportValidity()) return;
                    if (
                      !window.confirm(
                        'Publish this report? The client will be notified and can read it on the portal.',
                      )
                    ) {
                      return;
                    }
                    save(true);
                  }}
                >
                  Publish to client
                </button>
              </>
            )}
            <button type="button" disabled={busy} className="app-btn-muted h-10 px-4" onClick={closeForm}>
              Cancel
            </button>
          </div>
        </form>
      ) : null}

      {reports === null && !error ? <p className="text-sm text-slate-500">Loading…</p> : null}
      {reports && reports.length === 0 ? (
        <p className="text-sm text-slate-500">
          {isClient ? 'No hearing reports yet.' : 'No hearing reports on this case yet.'}
        </p>
      ) : null}

      {reports && reports.length > 0 ? (
        <ul className="space-y-4 text-sm">
          {reports.map((r) => (
            <li key={r.id} className="border-t border-slate-100 pt-4 first:border-t-0 first:pt-0">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="font-medium text-slate-900">Hearing on {formatDay(r.hearingDate)}</p>
                  <p className="mt-1 app-help">
                    {r.author?.name ? `By ${r.author.name}` : 'By your legal team'}
                    {r.publishedAt ? ` · published ${new Date(r.publishedAt).toLocaleString()}` : ''}
                  </p>
                </div>
                {!isClient ? (
                  <span
                    className={`app-status ${r.status === 'published' ? 'app-status-shared' : 'app-status-private'}`}
                  >
                    {r.status === 'published' ? 'Published to client' : 'Draft'}
                  </span>
                ) : null}
              </div>

              <dl className="mt-3 space-y-2">
                <div>
                  <dt className="text-slate-500">Outcome</dt>
                  <dd className="whitespace-pre-wrap text-slate-900">{r.outcome}</dd>
                </div>
                {r.nextSteps ? (
                  <div>
                    <dt className="text-slate-500">Next steps</dt>
                    <dd className="whitespace-pre-wrap text-slate-900">{r.nextSteps}</dd>
                  </div>
                ) : null}
                {r.nextHearingDate ? (
                  <div>
                    <dt className="text-slate-500">Next hearing</dt>
                    <dd className="text-slate-900">{formatDay(r.nextHearingDate)}</dd>
                  </div>
                ) : null}
                {!isClient && r.internalNotes ? (
                  <div className="rounded-md bg-slate-50 p-2">
                    <dt className="text-slate-500">Internal notes (staff only)</dt>
                    <dd className="whitespace-pre-wrap text-slate-900">{r.internalNotes}</dd>
                  </div>
                ) : null}
              </dl>

              {canWrite ? (
                <div className="mt-3 flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    className="app-btn-muted h-9 px-3"
                    onClick={() => startEdit(r)}
                  >
                    {r.status === 'published' ? 'Edit internal notes' : 'Edit'}
                  </button>
                  {r.status === 'draft' ? (
                    <>
                      <button
                        type="button"
                        disabled={busy}
                        className="app-btn-primary h-9 px-3"
                        onClick={() => onPublish(r)}
                      >
                        Publish
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        className="app-btn-muted h-9 px-3"
                        onClick={() => onDelete(r)}
                      >
                        Delete draft
                      </button>
                    </>
                  ) : null}
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
