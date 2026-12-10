'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { AppShell } from '../../../components/layout/AppShell';
import { apiGet, apiPatch } from '../../../lib/api';
import { useAuthStore } from '../../../store/auth.store';

type UserDetail = {
  id: string;
  name?: string | null;
  email: string;
  phone?: string | null;
  role: string;
  clientId?: string | null;
  mustChangePassword?: boolean;
  createdAt: string;
  updatedAt: string;
  client?: { id: string; name: string; email?: string | null } | null;
};

export default function UserDetailPage() {
  const params = useParams<{ id: string }>();
  const id = params.id;
  const hydrate = useAuthStore((s) => s.hydrateFromStorage);
  const authUser = useAuthStore((s) => s.user);
  const isAdmin = authUser?.role === 'admin';

  const [item, setItem] = useState<UserDetail | null>(null);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [role, setRole] = useState('clerk');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  useEffect(() => {
    hydrate();
  }, [hydrate]);

  useEffect(() => {
    if (!isAdmin || !id) {
      setLoading(false);
      return;
    }

    async function load() {
      try {
        setLoading(true);
        setError(null);
        const data = await apiGet<UserDetail>(`/users/${id}`);
        setItem(data);
        setName(data.name ?? '');
        setEmail(data.email);
        setPhone(data.phone ?? '');
        setRole(data.role);
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Failed to load user');
      } finally {
        setLoading(false);
      }
    }
    load();
  }, [id, isAdmin]);

  async function onSave(e: React.SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!isAdmin || item?.role === 'client') return;
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      const body: {
        name: string;
        email: string;
        phone: string;
        role: string;
        password?: string;
      } = { name, email, phone, role };
      if (password.trim()) body.password = password.trim();
      const updated = await apiPatch<UserDetail>(`/users/${id}`, body);
      setItem(updated);
      setPassword('');
      setSuccess(password.trim() ? 'User and password updated.' : 'User updated.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update user');
    } finally {
      setSaving(false);
    }
  }

  const isPortalClient = item?.role === 'client';

  return (
    <AppShell
      title={item?.name || item?.email || 'User'}
      subtitle="Staff profile, role assignment, and password reset"
      actions={
        <Link className="app-btn-muted" href="/users">
          Back to users
        </Link>
      }
    >
      {!isAdmin ? (
        <p className="app-alert-error">
          Only administrators can manage users.
        </p>
      ) : null}

      {loading ? <p className="text-sm text-slate-500">Loading…</p> : null}

      {error ? (
        <p className="app-alert-error mb-4">
          {error}
        </p>
      ) : null}

      {success ? (
        <p className="app-alert-success mb-4">
          {success}
        </p>
      ) : null}

      {isAdmin && item && isPortalClient ? (
        <div className="app-panel max-w-xl">
          <p className="text-sm text-slate-700">
            This is a client portal account created when the client was registered. Manage the
            profile from{' '}
            {item.clientId ? (
              <Link className="font-medium underline-offset-2 hover:underline" href={`/clients/${item.clientId}`}>
                the client page
              </Link>
            ) : (
              'Clients'
            )}
            .
          </p>
          <dl className="mt-4 space-y-2 text-sm">
            <div>
              <dt className="text-slate-500">Name</dt>
              <dd className="font-medium text-slate-900">{item.name ?? '—'}</dd>
            </div>
            <div>
              <dt className="text-slate-500">Email</dt>
              <dd className="font-medium text-slate-900">{item.email}</dd>
            </div>
            <div>
              <dt className="text-slate-500">Phone</dt>
              <dd className="font-medium text-slate-900">{item.phone ?? '—'}</dd>
            </div>
          </dl>
          {item.mustChangePassword ? (
            <p className="app-alert-warn mt-3">
              Password change still required on next login.
            </p>
          ) : null}
        </div>
      ) : null}

      {isAdmin && item && !isPortalClient ? (
        <form
          onSubmit={onSave}
          className="flex max-w-xl flex-col gap-4 app-panel"
        >
          <label className="flex flex-col gap-2">
            <span className="app-label">Name</span>
            <input
              className="app-input"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
            />
          </label>

          <label className="flex flex-col gap-2">
            <span className="app-label">Email</span>
            <input
              type="email"
              className="app-input"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          </label>

          <label className="flex flex-col gap-2">
            <span className="app-label">Phone</span>
            <input
              className="app-input"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              minLength={8}
              required
            />
          </label>

          <label className="flex flex-col gap-2">
            <span className="app-label">Role</span>
            <select className="app-select" value={role} onChange={(e) => setRole(e.target.value)}>
              <option value="admin">Admin</option>
              <option value="lawyer">Lawyer</option>
              <option value="clerk">Clerk</option>
            </select>
          </label>

          <label className="flex flex-col gap-2">
            <span className="app-label">Reset password (optional)</span>
            <input
              type="password"
              className="app-input"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              minLength={8}
              placeholder="Leave blank to keep current"
            />
          </label>

          {item.mustChangePassword ? (
            <p className="app-alert-warn">
              User still needs to change their temporary (phone) password on next login.
            </p>
          ) : null}

          <p className="app-help">
            Created {new Date(item.createdAt).toLocaleString()} · Updated{' '}
            {new Date(item.updatedAt).toLocaleString()}
          </p>

          <button type="submit" disabled={saving} className="app-btn-primary mt-2">
            {saving ? 'Saving…' : 'Save changes'}
          </button>
        </form>
      ) : null}
    </AppShell>
  );
}
