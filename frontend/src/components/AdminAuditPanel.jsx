import { useEffect, useState } from 'react';
import { getAdminAuditLog } from '../services/api';

const resources = {
  account: 'Admin accounts',
  student: 'Students',
  question: 'Questions',
  post: 'Blog posts',
  category: 'Categories',
  comment: 'Comments',
  domain: 'Study domains',
  module: 'Study modules',
  flashcard: 'Flashcard decks',
  settings: 'Settings',
};

const actions = {
  signed_in: 'Signed in',
  created: 'Created',
  updated: 'Updated',
  deleted: 'Deleted',
  published: 'Published',
  drafted: 'Saved as draft',
  archived: 'Archived',
  imported: 'Imported',
  enabled: 'Enabled',
  disabled: 'Disabled',
  approved: 'Approved',
  rejected: 'Rejected',
  marked_pending: 'Marked pending',
  password_changed: 'Changed password',
  password_reset: 'Reset password',
  password_reset_requested: 'Sent password reset code',
  recovery_email_changed: 'Changed recovery email',
};

const timeFormat = new Intl.DateTimeFormat('en', { dateStyle: 'medium', timeStyle: 'short' });
const initialPage = { resource: '', cursors: [null] };

export default function AdminAuditPanel() {
  const [page, setPage] = useState(initialPage);
  const [result, setResult] = useState(null);
  const loading = result?.page !== page;
  const data = loading ? null : result.data;
  const error = loading ? '' : result.error;
  const { resource, cursors } = page;

  useEffect(() => {
    const controller = new AbortController();
    getAdminAuditLog({ resource, before: cursors.at(-1), signal: controller.signal })
      .then((data) => {
        if (!controller.signal.aborted) setResult({ page, data });
      })
      .catch((failure) => {
        if (!controller.signal.aborted) setResult({ page, error: failure.message });
      });
    return () => controller.abort();
  }, [page, resource, cursors]);

  function refresh() {
    setPage({ resource, cursors: [null] });
  }

  return (
    <section>
      <div className="dashboard-heading">
        <h1>Audit Log</h1>
        <button className="secondary-button" disabled={loading} onClick={refresh} type="button">Refresh</button>
      </div>
      <div className="dashboard-panel">
        <div className="audit-toolbar">
          <label htmlFor="audit-resource">Activity type</label>
          <select id="audit-resource" value={resource} onChange={(event) => {
            setPage({ resource: event.target.value, cursors: [null] });
          }}>
            <option value="">All activity</option>
            {Object.entries(resources).map(([value, label]) => (
              <option key={value} value={value}>{label}</option>
            ))}
          </select>
        </div>
        {loading && <p className="audit-state" role="status">Loading activity…</p>}
        {error && <p className="audit-state error-text" role="alert">{error}</p>}
        {data && !data.entries.length && (
          <p className="audit-state" role="status">
            {resource ? 'No activity for this type yet.' : 'Admin activity will appear here as actions are recorded.'}
          </p>
        )}
        {data?.entries.length > 0 && (
          <div className="dashboard-table-wrap">
            <table className="dashboard-table audit-table">
              <thead>
                <tr>
                  <th scope="col">Action and record</th>
                  <th scope="col">
                    <span className="audit-desktop">Administrator</span>
                    <span className="audit-mobile">Administrator and time</span>
                  </th>
                  <th className="audit-desktop" scope="col">Date and time</th>
                </tr>
              </thead>
              <tbody>
                {data.entries.map((entry) => (
                  <tr key={entry.id}>
                    <td>
                      {actions[entry.action] || entry.action}
                      <small>{resources[entry.resource] || entry.resource}</small>
                      {entry.target_id && <small>ID {entry.target_id}</small>}
                      {entry.item_count != null && <small>{entry.item_count} {entry.item_count === 1 ? 'item' : 'items'}</small>}
                    </td>
                    <td>
                      {entry.admin_username}
                      <small className="audit-mobile">
                        <time dateTime={entry.created_at}>{timeFormat.format(new Date(entry.created_at))}</time>
                      </small>
                    </td>
                    <td className="audit-desktop">
                      <time dateTime={entry.created_at}>{timeFormat.format(new Date(entry.created_at))}</time>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {(cursors.length > 1 || data?.nextCursor) && (
          <nav className="dashboard-pagination audit-pagination" aria-label="Audit log pages">
            <button disabled={loading || cursors.length === 1} onClick={() => setPage({ resource, cursors: cursors.slice(0, -1) })} type="button">Newer</button>
            <span>Page {cursors.length}</span>
            <button disabled={loading || !data?.nextCursor} onClick={() => setPage({ resource, cursors: [...cursors, data.nextCursor] })} type="button">Older</button>
          </nav>
        )}
      </div>
    </section>
  );
}
