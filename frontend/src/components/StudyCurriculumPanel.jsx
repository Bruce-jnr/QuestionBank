import { useEffect, useState } from 'react';
import ButtonLoader from './ButtonLoader';
import ActionIcon from './ActionIcon';
import { useConfirmation } from './confirmation';
import { clientNeeds } from '../data/studyQuestions';
import {
  createCategory,
  createStudyModule,
  deleteStudyModule,
  deleteCategory,
  getAdminCategories,
  updateCategory,
  updateStudyModule,
} from '../services/api';

const blankModule = {
  topicId: '',
  title: '',
  summary: '',
  content: '',
  estimatedMinutes: 15,
  displayOrder: 0,
  isPublished: true,
};
function topicEditor(topic) {
  return {
    kind: 'topic',
    id: topic?.id,
    form: {
      name: topic?.name || '',
      description: topic?.description || '',
      clientNeed: topic?.client_need || '',
      distribution: topic?.distribution ?? '',
      displayOrder: topic?.display_order ?? 0,
      isPublished: topic?.is_published ?? true,
    },
  };
}

export default function StudyCurriculumPanel() {
  const requestConfirmation = useConfirmation();
  const [topics, setTopics] = useState([]);
  const [editor, setEditor] = useState(null);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  async function load() {
    try {
      const topicData = await getAdminCategories('STUDY');
      setTopics(topicData.categories || []);
    } catch (requestError) {
      setError(requestError.message);
    }
  }
  useEffect(() => {
    getAdminCategories('STUDY')
      .then(({ categories }) => setTopics(categories || []))
      .catch((requestError) => setError(requestError.message));
  }, []);

  async function save(event) {
    event.preventDefault();
    setSaving(true);
    setError('');
    try {
      if (editor.kind === 'module') {
        if (editor.id) await updateStudyModule(editor.id, editor.form);
        else await createStudyModule(editor.form);
      } else {
        const fields = editor.form;
        const topicPayload = {
          ...fields,
          type: 'STUDY',
          clientNeed: fields.clientNeed || null,
          distribution: fields.clientNeed ? Number(fields.distribution) : null,
          displayOrder: Number(fields.displayOrder),
        };
        if (editor.id) await updateCategory(editor.id, topicPayload);
        else await createCategory(topicPayload);
      }
      setEditor(null);
      await load();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSaving(false);
    }
  }

  function confirmRemoval(kind, record, trigger) {
    const isTopic = kind === 'topic';
    requestConfirmation(trigger, {
      title: `Delete this ${kind}?`,
      description: isTopic
        ? `This will permanently delete “${record.name}” and its study modules.`
        : `This will permanently delete “${record.title}”.`,
      confirmLabel: `Delete ${kind}`,
      pendingLabel: 'Deleting…',
      destructive: true,
      onConfirm: async () => {
        setError('');
        if (isTopic) await deleteCategory(record.id);
        else await deleteStudyModule(record.id);
        await load();
      },
    });
  }

  function renderTopic(topic) {
    return (
      <article key={topic.id}>
        <div className="curriculum-topic-heading">
          <div>
            <h3>{topic.name}</h3>
            {!topic.is_published && <small>Unpublished</small>}
            {topic.description && <p>{topic.description}</p>}
          </div>
          <div className="dashboard-actions curriculum-topic-actions">
            <button aria-label={`Edit ${topic.name}`} className="icon-button" onClick={() => setEditor(topicEditor(topic))} type="button" title="Edit topic">
              <ActionIcon name="edit" />
            </button>
            <button aria-haspopup="dialog" aria-label={`Delete ${topic.name}`} className="delete-action" onClick={(event) => confirmRemoval('topic', topic, event.currentTarget)} type="button" title="Delete topic">
              <ActionIcon name="delete" />
            </button>
          </div>
        </div>
        <div className="module-list">
          {topic.modules?.map((module) => (
            <div key={module.id}>
              <div>
                <strong>{module.title}</strong>
                <small>
                  {module.estimated_minutes
                    ? `${module.estimated_minutes} min`
                    : 'Self-paced'}
                </small>
              </div>
              <div className="dashboard-actions">
                <button
                  aria-label={`Edit ${module.title}`}
                  className="icon-button"
                  onClick={() =>
                    setEditor({
                      kind: 'module',
                      id: module.id,
                      form: {
                        topicId: module.topic_id,
                        title: module.title,
                        summary: module.summary || '',
                        content: module.content || '',
                        estimatedMinutes:
                          module.estimated_minutes || '',
                        displayOrder: module.display_order,
                        isPublished: module.is_published,
                      },
                    })
                  }
                  type="button"
                  title="Edit module"
                >
                  <ActionIcon name="edit" />
                </button>
                <button
                  className="delete-action"
                  aria-haspopup="dialog"
                  aria-label={`Delete ${module.title}`}
                  onClick={(event) => confirmRemoval('module', module, event.currentTarget)}
                  type="button"
                  title="Delete module"
                >
                  <ActionIcon name="delete" />
                </button>
              </div>
            </div>
          ))}
        </div>
        <button
          className="add-module-button"
          onClick={() =>
            setEditor({
              kind: 'module',
              form: { ...blankModule, topicId: topic.id },
            })
          }
          type="button"
        >
          + Add module
        </button>
      </article>
    );
  }

  const clinicalTopics = topics.filter((topic) => !topic.client_need);
  const clientNeedGuides = topics.filter((topic) => topic.client_need);

  return (
    <>
      <div className="dashboard-heading">
        <div>
          <h1>Study Topics</h1>
          <p>Create clinical topics for practice and manage their study lessons.</p>
        </div>
        <button onClick={() => setEditor(topicEditor())} type="button">Add Clinical Topic</button>
      </div>
      {error && <p className="error-text" role="alert">{error}</p>}
      <section aria-label="Clinical topics" className="curriculum-topics">
        {clinicalTopics.map(renderTopic)}
        {!clinicalTopics.length && <p className="empty-state">No clinical topics yet.</p>}
      </section>
      {clientNeedGuides.length > 0 && (
        <details className="client-need-curriculum">
          <summary>Client Need study guides</summary>
          <div className="curriculum-topics">
            {clientNeedGuides.map(renderTopic)}
          </div>
        </details>
      )}
      {editor && (
        <CurriculumEditor
          editor={editor}
          onClose={() => setEditor(null)}
          onSave={save}
          saving={saving}
          setEditor={setEditor}
        />
      )}
    </>
  );
}

function CurriculumEditor({
  editor,
  onClose,
  onSave,
  saving,
  setEditor,
}) {
  const field = (name, value) =>
    setEditor({ ...editor, form: { ...editor.form, [name]: value } });
  return (
    <div className="admin-modal-backdrop">
      <form
        className="admin-modal category-editor stacked-form"
        onSubmit={onSave}
      >
        <div className="modal-heading">
          <div>
            <h2>
              {editor.id ? 'Edit' : 'Add'} {editor.kind === 'module' ? 'module' : editor.form.clientNeed ? 'Client Need guide' : 'clinical topic'}
            </h2>
          </div>
          <button aria-label="Close curriculum editor" className="modal-close-button" disabled={saving} onClick={onClose} title="Close" type="button">
            <ActionIcon name="close" />
          </button>
        </div>
        {editor.kind === 'topic' && (
          <>
            <label>
              Topic name
              <input
                required
                value={editor.form.name || ''}
                onChange={(e) => field('name', e.target.value)}
              />
            </label>
            <label>
              Description
              <textarea
                value={editor.form.description || ''}
                onChange={(e) => field('description', e.target.value)}
              />
            </label>
            {editor.form.clientNeed && (
              <>
                <label>
                  Client Need
                  <select required value={editor.form.clientNeed} onChange={(e) => field('clientNeed', e.target.value)}>
                    <option value="">Select mapping</option>
                    {clientNeeds.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                  </select>
                </label>
                <label>
                  Distribution %
                  <input max="100" min="0" required type="number" value={editor.form.distribution} onChange={(e) => field('distribution', e.target.value)} />
                </label>
              </>
            )}
          </>
        )}
        {editor.kind === 'module' && (
          <>
            <label>
              Module title
              <input
                required
                value={editor.form.title}
                onChange={(e) => field('title', e.target.value)}
              />
            </label>
            <label>
              Summary
              <textarea
                value={editor.form.summary}
                onChange={(e) => field('summary', e.target.value)}
              />
            </label>
            <label>
              Lesson content
              <textarea
                className="module-content-editor"
                value={editor.form.content}
                onChange={(e) => field('content', e.target.value)}
              />
            </label>
            <label>
              Estimated minutes
              <input
                min="1"
                type="number"
                value={editor.form.estimatedMinutes}
                onChange={(e) => field('estimatedMinutes', e.target.value)}
              />
            </label>
          </>
        )}
        <label>
          Display order
          <input
            min="0"
            type="number"
            value={editor.form.displayOrder}
            onChange={(e) => field('displayOrder', e.target.value)}
          />
        </label>
        <label className="post-featured-toggle">
          <input
            checked={editor.form.isPublished}
            onChange={(e) => field('isPublished', e.target.checked)}
            type="checkbox"
          />{' '}
          Published
        </label>
        <div className="question-editor-actions">
          <button
            className="secondary-button"
            disabled={saving}
            onClick={onClose}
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
  );
}
