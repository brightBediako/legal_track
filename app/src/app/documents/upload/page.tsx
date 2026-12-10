'use client';

import Link from 'next/link';
import { Suspense, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { AppShell } from '../../../components/layout/AppShell';
import { DOCUMENT_CATEGORIES } from '../../../lib/document-categories';
import { apiGet, apiUpload } from '../../../lib/api';
import { useAuthStore } from '../../../store/auth.store';

type CaseItem = {
  id: string;
  title: string;
};

type DocumentResponse = {
  id: string;
  filename: string;
  provider: string;
  caseId?: string | null;
  category: string;
  version: number;
  sharedWithClient?: boolean;
};

type Provider = 'local' | 'cloudinary' | 's3';

const ALLOWED_EXTENSIONS = [
  'png',
  'jpeg',
  'jpg',
  'docx',
  'doc',
  'pdf',
  'mp3',
  'mp4',
] as const;

const ALLOWED_ACCEPT = '.png,.jpeg,.jpg,.docx,.doc,.pdf,.mp3,.mp4';

function getExtension(filename: string): string {
  const parts = filename.toLowerCase().split('.');
  return parts.length > 1 ? (parts.pop() ?? '') : '';
}

function isAllowedFile(filename: string): boolean {
  const ext = getExtension(filename);
  return (ALLOWED_EXTENSIONS as readonly string[]).includes(ext);
}

function UploadDocumentPageContent() {
  const hydrate = useAuthStore((s) => s.hydrateFromStorage);
  const user = useAuthStore((s) => s.user);
  const isClient = user?.role === 'client';
  const searchParams = useSearchParams();
  const initialCaseId = searchParams.get('caseId') ?? '';
  const replacesDocumentId = searchParams.get('replacesDocumentId') ?? '';

  const [cases, setCases] = useState<CaseItem[]>([]);
  const [loadingCases, setLoadingCases] = useState(true);
  const [file, setFile] = useState<File | null>(null);
  const [provider, setProvider] = useState<Provider>('local');
  const [caseId, setCaseId] = useState(initialCaseId);
  const [category, setCategory] = useState('other');
  const [sharedWithClient, setSharedWithClient] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<DocumentResponse | null>(null);

  useEffect(() => {
    hydrate();
  }, [hydrate]);

  useEffect(() => {
    setCaseId(initialCaseId);
  }, [initialCaseId]);

  useEffect(() => {
    async function loadCases() {
      try {
        const data = await apiGet<CaseItem[]>('/cases');
        setCases(data);
      } catch {
        setCases([]);
      } finally {
        setLoadingCases(false);
      }
    }
    loadCases();
  }, []);

  useEffect(() => {
    if (!replacesDocumentId) return;
    async function loadPrevious() {
      try {
        const versions = await apiGet<DocumentResponse[]>(
          `/documents/${replacesDocumentId}/versions`,
        );
        const current = versions.find((d) => d.id === replacesDocumentId) ?? versions[0];
        if (current?.category) setCategory(current.category);
        if (current?.caseId) setCaseId(current.caseId);
        if (typeof current?.sharedWithClient === 'boolean') {
          setSharedWithClient(current.sharedWithClient);
        }
      } catch {
        // keep defaults
      }
    }
    loadPrevious();
  }, [replacesDocumentId]);

  function onFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    setError(null);
    setSuccess(null);
    const next = e.target.files?.[0] ?? null;
    if (next && !isAllowedFile(next.name)) {
      setFile(null);
      e.target.value = '';
      setError(`Unsupported file type. Allowed: ${ALLOWED_EXTENSIONS.join(', ')}`);
      return;
    }
    setFile(next);
  }

  async function onSubmit(e: React.SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setSuccess(null);

    if (!file) {
      setError('Please choose a file to upload.');
      return;
    }

    if (!isAllowedFile(file.name)) {
      setError(`Unsupported file type. Allowed: ${ALLOWED_EXTENSIONS.join(', ')}`);
      return;
    }

    if (isClient && !caseId && !replacesDocumentId) {
      setError('Please select one of your cases for this upload.');
      return;
    }

    try {
      setSubmitting(true);

      const form = new FormData();
      form.append('file', file);
      form.append('provider', provider);
      form.append('category', category);
      if (caseId) form.append('caseId', caseId);
      if (replacesDocumentId) form.append('replacesDocumentId', replacesDocumentId);
      if (!isClient) form.append('sharedWithClient', String(sharedWithClient && Boolean(caseId)));

      const data = await apiUpload<DocumentResponse>('/documents/upload', form);
      setSuccess(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AppShell
      title={replacesDocumentId ? 'Upload new version' : 'Upload document'}
      subtitle="Local upload for testing (Cloudinary/S3 optional)"
      actions={
        <div className="flex items-center gap-2">
          <Link className="app-btn-muted" href="/documents">
            Documents
          </Link>
          <Link className="app-btn-muted" href="/cases">
            Cases
          </Link>
          <Link className="app-btn-muted" href="/dashboard">
            Dashboard
          </Link>
        </div>
      }
    >
      <form
        onSubmit={onSubmit}
        className="flex max-w-xl flex-col gap-4 app-panel"
      >
        {replacesDocumentId ? (
          <p className="app-alert-info">
            Creating a new version of document <span className="font-medium">{replacesDocumentId}</span>.
          </p>
        ) : null}

        <label className="flex flex-col gap-2">
          <span className="app-label">File</span>
          <input
            type="file"
            name="file"
            accept={ALLOWED_ACCEPT}
            onChange={onFileChange}
            className="text-sm"
            required
          />
          <span className="app-help">
            Allowed: png, jpeg, jpg, docx, doc, pdf, mp3, mp4
          </span>
        </label>

        <label className="flex flex-col gap-2">
          <span className="app-label">Category</span>
          <select
            className="app-select"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            disabled={Boolean(replacesDocumentId)}
          >
            {DOCUMENT_CATEGORIES.map((c) => (
              <option key={c.value} value={c.value}>
                {c.label}
              </option>
            ))}
          </select>
        </label>

        <label className="flex flex-col gap-2">
          <span className="app-label">Provider</span>
          <select
            name="provider"
            value={provider}
            onChange={(e) => setProvider(e.target.value as Provider)}
            className="app-select"
          >
            <option value="local">Local (/upload)</option>
            <option value="cloudinary">Cloudinary</option>
            <option value="s3">S3</option>
          </select>
        </label>

        <label className="flex flex-col gap-2">
          <span className="app-label">{isClient ? 'Case' : 'Case (optional)'}</span>
          <select
            name="caseId"
            value={caseId}
            onChange={(e) => setCaseId(e.target.value)}
            className="app-select"
            disabled={loadingCases || Boolean(replacesDocumentId)}
            required={isClient && !replacesDocumentId}
          >
            <option value="">{isClient ? 'Select a case' : 'No case'}</option>
            {cases.map((c) => (
              <option key={c.id} value={c.id}>
                {c.title}
              </option>
            ))}
          </select>
          {isClient ? (
            <span className="app-help">Uploads must be attached to one of your cases.</span>
          ) : null}
        </label>

        {!isClient ? (
          <label className="flex items-start gap-2">
            <input
              type="checkbox"
              checked={sharedWithClient && Boolean(caseId)}
              disabled={!caseId}
              onChange={(e) => setSharedWithClient(e.target.checked)}
              className="mt-0.5 size-4 rounded border-slate-300"
            />
            <span className="flex flex-col">
              <span className="app-label">Share with client</span>
              <span className="app-help">
                {caseId
                  ? 'Visible in the client portal for this case. Applies to all versions.'
                  : 'Link a case to share this document with its client.'}
              </span>
            </span>
          </label>
        ) : null}

        {error ? (
          <p className="app-alert-error">
            {error}
          </p>
        ) : null}

        {success ? (
          <p className="app-alert-success">
            Uploaded <span className="font-medium">{success.filename}</span> as{' '}
            <span className="font-medium">v{success.version}</span> ({success.category}).
          </p>
        ) : null}

        <button type="submit" disabled={submitting} className="app-btn-primary mt-2">
          {submitting ? 'Uploading…' : replacesDocumentId ? 'Upload new version' : 'Upload document'}
        </button>
      </form>
    </AppShell>
  );
}

// useSearchParams() needs a Suspense boundary for `next build` (static prerender).
export default function UploadDocumentPage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-slate-500">Loading…</p>}>
      <UploadDocumentPageContent />
    </Suspense>
  );
}
