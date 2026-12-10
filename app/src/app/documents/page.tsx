'use client';

import Link from 'next/link';
import { Suspense, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { AppShell } from '../../components/layout/AppShell';
import { DOCUMENT_CATEGORIES, documentCategoryLabel } from '../../lib/document-categories';
import { apiGet, apiGetBlob, apiPatch } from '../../lib/api';
import { useAuthStore } from '../../store/auth.store';

type DocumentItem = {
  id: string;
  filename: string;
  provider: string;
  caseId?: string | null;
  category: string;
  version: number;
  isLatest: boolean;
  rootDocumentId?: string | null;
  sharedWithClient: boolean;
  createdAt: string;
  case?: { id: string; title: string } | null;
};

type CaseOption = { id: string; title: string };

type AccessResponse = {
  url: string;
  provider?: string;
  requiresAuth?: boolean;
  expiresInSeconds?: number;
};

function DocumentsPageContent() {
  const hydrate = useAuthStore((s) => s.hydrateFromStorage);
  const user = useAuthStore((s) => s.user);
  const isStaff = Boolean(user) && user?.role !== 'client';
  const searchParams = useSearchParams();
  const initialCaseId = searchParams.get('caseId') ?? '';
  const initialCategory = searchParams.get('category') ?? '';

  const [documents, setDocuments] = useState<DocumentItem[]>([]);
  const [cases, setCases] = useState<CaseOption[]>([]);
  const [caseId, setCaseId] = useState(initialCaseId);
  const [category, setCategory] = useState(initialCategory);
  const [showAllVersions, setShowAllVersions] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [openingId, setOpeningId] = useState<string | null>(null);
  const [sharingId, setSharingId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  useEffect(() => {
    hydrate();
  }, [hydrate]);

  useEffect(() => {
    setCaseId(initialCaseId);
    setCategory(initialCategory);
  }, [initialCaseId, initialCategory]);

  useEffect(() => {
    async function loadCases() {
      try {
        const data = await apiGet<CaseOption[]>('/cases');
        setCases(data);
      } catch {
        setCases([]);
      }
    }
    loadCases();
  }, []);

  useEffect(() => {
    async function run() {
      try {
        setLoading(true);
        setError(null);
        const params = new URLSearchParams();
        if (caseId) params.set('caseId', caseId);
        if (category) params.set('category', category);
        if (showAllVersions) params.set('latestOnly', '0');
        const qs = params.toString();
        const data = await apiGet<DocumentItem[]>(`/documents${qs ? `?${qs}` : ''}`);
        setDocuments(data);
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Failed to load documents');
      } finally {
        setLoading(false);
      }
    }
    const timer = window.setTimeout(run, 150);
    return () => window.clearTimeout(timer);
  }, [caseId, category, showAllVersions]);

  async function openDocument(id: string) {
    setActionError(null);
    setOpeningId(id);
    try {
      const access = await apiGet<AccessResponse>(`/documents/${id}/access`);
      if (!access.url) {
        throw new Error('Access URL was not returned');
      }

      if (access.requiresAuth || access.provider === 'local') {
        const blob = await apiGetBlob(access.url);
        const objectUrl = URL.createObjectURL(blob);
        window.open(objectUrl, '_blank', 'noopener,noreferrer');
        window.setTimeout(() => URL.revokeObjectURL(objectUrl), 60_000);
        return;
      }

      window.open(access.url, '_blank', 'noopener,noreferrer');
    } catch (e) {
      setActionError(e instanceof Error ? e.message : 'Failed to open document');
    } finally {
      setOpeningId(null);
    }
  }

  async function toggleSharing(doc: DocumentItem) {
    if (!doc.caseId) return;
    const next = !doc.sharedWithClient;
    if (
      next &&
      !window.confirm(`Share "${doc.filename}" (all versions) with the client on this case?`)
    ) {
      return;
    }
    setActionError(null);
    setSharingId(doc.id);
    try {
      await apiPatch(`/documents/${doc.id}`, { sharedWithClient: next });
      // Sharing applies to the whole version chain.
      const rootId = doc.rootDocumentId ?? doc.id;
      setDocuments((prev) =>
        prev.map((d) =>
          (d.rootDocumentId ?? d.id) === rootId ? { ...d, sharedWithClient: next } : d,
        ),
      );
    } catch (e) {
      setActionError(e instanceof Error ? e.message : 'Failed to update sharing');
    } finally {
      setSharingId(null);
    }
  }

  const uploadHref = caseId
    ? `/documents/upload?caseId=${encodeURIComponent(caseId)}`
    : '/documents/upload';

  return (
    <AppShell
      title="Documents"
      subtitle={caseId ? 'Filtered by case' : 'Uploaded files linked to cases'}
      actions={
        <div className="flex items-center gap-2">
          <Link className="app-btn-primary h-10 px-4" href={uploadHref}>
            Upload document
          </Link>
          <Link className="app-btn-muted" href="/cases">
            Cases
          </Link>
        </div>
      }
    >
      <div className="app-panel mb-6 grid max-w-4xl gap-4 sm:grid-cols-3">
        <label className="flex flex-col gap-2">
          <span className="app-label">Case</span>
          <select className="app-select" value={caseId} onChange={(e) => setCaseId(e.target.value)}>
            <option value="">All cases</option>
            {cases.map((c) => (
              <option key={c.id} value={c.id}>
                {c.title}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-2">
          <span className="app-label">Category</span>
          <select
            className="app-select"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
          >
            <option value="">All categories</option>
            {DOCUMENT_CATEGORIES.map((c) => (
              <option key={c.value} value={c.value}>
                {c.label}
              </option>
            ))}
          </select>
        </label>
        <label className="flex items-end gap-2 pb-2">
          <input
            type="checkbox"
            checked={showAllVersions}
            onChange={(e) => setShowAllVersions(e.target.checked)}
            className="size-4 rounded border-slate-300"
          />
          <span className="app-label">Show all versions</span>
        </label>
      </div>

      {loading ? <p className="text-sm text-slate-500">Loading…</p> : null}

      {error ? (
        <p className="app-alert-error mb-4">
          {error}
        </p>
      ) : null}

      {actionError ? (
        <p className="app-alert-error mb-4">
          {actionError}
        </p>
      ) : null}

      <div className="app-table-wrap">
        <table className="app-table">
          <thead>
            <tr>
              <th>Filename</th>
              <th>Category</th>
              <th>Version</th>
              <th>Case</th>
              {isStaff ? <th>Client access</th> : null}
              <th>Date</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {!loading && documents.length === 0 ? (
              <tr>
                <td className="text-slate-500" colSpan={isStaff ? 7 : 6}>
                  No documents yet.
                </td>
              </tr>
            ) : (
              documents.map((doc) => (
                <tr key={doc.id}>
                  <td className="font-medium">{doc.filename}</td>
                  <td>{documentCategoryLabel(doc.category)}</td>
                  <td>
                    v{doc.version}
                    {!doc.isLatest ? (
                      <span className="ml-1 app-help">(old)</span>
                    ) : null}
                  </td>
                  <td>
                    {doc.case ? (
                      <Link href={`/cases/${doc.case.id}`} className="app-link">
                        {doc.case.title}
                      </Link>
                    ) : (
                      '—'
                    )}
                  </td>
                  {isStaff ? (
                    <td>
                      <span
                        className={`app-status ${doc.sharedWithClient ? 'app-status-shared' : 'app-status-private'}`}
                      >
                        {doc.sharedWithClient ? 'Shared' : 'Staff only'}
                      </span>
                    </td>
                  ) : null}
                  <td>
                    {new Date(doc.createdAt).toLocaleString()}
                  </td>
                  <td>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        className="app-btn-muted h-9 px-3"
                        disabled={openingId === doc.id}
                        onClick={() => openDocument(doc.id)}
                      >
                        {openingId === doc.id ? 'Opening…' : 'Open'}
                      </button>
                      <Link
                        className="app-btn-muted h-9 px-3 inline-flex items-center"
                        href={`/documents/upload?replacesDocumentId=${encodeURIComponent(doc.id)}${
                          doc.caseId ? `&caseId=${encodeURIComponent(doc.caseId)}` : ''
                        }`}
                      >
                        New version
                      </Link>
                      {isStaff && doc.caseId ? (
                        <button
                          type="button"
                          className="app-btn-muted h-9 px-3"
                          disabled={sharingId === doc.id}
                          onClick={() => toggleSharing(doc)}
                        >
                          {sharingId === doc.id
                            ? 'Saving…'
                            : doc.sharedWithClient
                              ? 'Unshare'
                              : 'Share with client'}
                        </button>
                      ) : null}
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </AppShell>
  );
}

// useSearchParams() needs a Suspense boundary for `next build` (static prerender).
export default function DocumentsPage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-slate-500">Loading…</p>}>
      <DocumentsPageContent />
    </Suspense>
  );
}
