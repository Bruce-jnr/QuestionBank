import { useEffect, useState } from 'react';
import {
  createCategory,
  deleteCategory,
  getAdminCategories,
  updateCategory,
} from '../services/api';
import ButtonLoader from './ButtonLoader';
import ActionIcon from './ActionIcon';

const emptyForm = {
  name: '',
  slug: '',
  description: '',
};

export default function CategoryPanel() {
  const [categories, setCategories] = useState([]);
  const [form, setForm] = useState(emptyForm);
  const [editing, setEditing] = useState(null);
  const [showEditor, setShowEditor] = useState(false);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState(null);

  async function loadCategories() {
    try {
      const data = await getAdminCategories('BLOG');
      setCategories(data.categories || []);
    } catch (requestError) {
      setError(requestError.message);
    }
  }

  useEffect(() => {
    getAdminCategories('BLOG')
      .then((data) => setCategories(data.categories || []))
      .catch((requestError) => setError(requestError.message));
  }, []);

  function openEditor(category = null) {
    setEditing(category);
    setForm(
      category
        ? {
            name: category.name,
            slug: category.slug || '',
            description: category.description || '',
          }
        : emptyForm,
    );
    setError('');
    setShowEditor(true);
  }

  async function save(event) {
    event.preventDefault();
    setError('');
    setSaving(true);
    const payload = { ...form, type: 'BLOG' };
    try {
      if (editing) await updateCategory(editing.id, payload);
      else await createCategory(payload);
      setShowEditor(false);
      setEditing(null);
      setForm(emptyForm);
      await loadCategories();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSaving(false);
    }
  }

  async function remove(category) {
    if (!window.confirm(`Delete "${category.name}"?`)) return;
    setDeletingId(category.id);
    try {
      await deleteCategory(category.id);
      await loadCategories();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <>
      <div className="dashboard-heading">
        <div>
          <h1>Blog Categories</h1>
          <p>Organize articles published on the blog.</p>
        </div>
        <button onClick={() => openEditor()} type="button">
          Add Blog Category
        </button>
      </div>
      {error && <p className="error-text">{error}</p>}
      <section className="dashboard-panel">
        <div className="dashboard-table-wrap">
          <table className="dashboard-table category-table">
            <thead>
              <tr>
                <th>Name</th>

                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {categories.map((category) => (
                <tr key={category.id}>
                  <td>
                    <strong>{category.name}</strong>
                    <small>{category.description || 'No description'}</small>
                  </td>

                  <td>
                    <div className="dashboard-actions">
                      <button
                        aria-label={`Edit ${category.name}`}
                        className="icon-button"
                        onClick={() => openEditor(category)}
                        title="Edit"
                        type="button"
                      >
                        <ActionIcon name="edit" />
                      </button>
                      <button
                        aria-busy={deletingId === category.id}
                        className="delete-action"
                        disabled={deletingId !== null}
                        onClick={() => remove(category)}
                        type="button"
                        aria-label={`Delete ${category.name}`}
                        title="Delete"
                      >
                        <ButtonLoader
                          loading={deletingId === category.id}
                          loadingText="Deleting..."
                        >
                          <ActionIcon name="delete" />
                        </ButtonLoader>
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {!categories.length && (
            <p className="empty-state">No blog categories found.</p>
          )}
        </div>
      </section>
      {showEditor && (
        <div className="admin-modal-backdrop">
          <form
            className="admin-modal category-editor stacked-form"
            onSubmit={save}
          >
            <div className="modal-heading">
              <div>
                <span className="category-label">Blog category</span>
                <h2>{editing ? 'Edit Category' : 'Add Category'}</h2>
              </div>
              <button
                aria-label="Close editor"
                className="modal-close-button"
                disabled={saving}
                onClick={() => setShowEditor(false)}
                title="Close"
                type="button"
              >
                <ActionIcon name="close" />
              </button>
            </div>
            <label>
              Name
              <input
                required
                value={form.name}
                onChange={(event) =>
                  setForm({ ...form, name: event.target.value })
                }
              />
            </label>
            <label>
              Slug
              <input
                value={form.slug}
                onChange={(event) =>
                  setForm({ ...form, slug: event.target.value })
                }
                placeholder="Generated automatically when blank"
              />
            </label>
            <label>
              Description
              <textarea
                value={form.description}
                onChange={(event) =>
                  setForm({ ...form, description: event.target.value })
                }
              />
            </label>
            <div className="question-editor-actions">
              <button
                className="secondary-button"
                disabled={saving}
                onClick={() => setShowEditor(false)}
                type="button"
              >
                Cancel
              </button>
              <button aria-busy={saving} disabled={saving} type="submit">
                <ButtonLoader loading={saving} loadingText="Saving...">
                  Save
                </ButtonLoader>
              </button>
            </div>
          </form>
        </div>
      )}
    </>
  );
}
