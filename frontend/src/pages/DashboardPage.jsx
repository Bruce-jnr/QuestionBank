import { lazy, Suspense, useEffect, useState } from 'react';
import LogoMark from '../components/LogoMark';
import CategoryPanel from '../components/CategoryPanel';
import FlashcardAdminPanel from '../components/FlashcardAdminPanel';
import StudyCurriculumPanel from '../components/StudyCurriculumPanel';
import ButtonLoader from '../components/ButtonLoader';
import ActionIcon from '../components/ActionIcon';
import AdminAccountPanel from '../components/AdminAccountPanel';
import AdminAuditPanel from '../components/AdminAuditPanel';
import AdminRecordDetails from '../components/AdminRecordDetails';
import PostImage from '../components/PostImage';
import { useConfirmation } from '../components/confirmation';
import {
  createPost,
  deletePost,
  deleteStudent,
  getAdminPosts,
  getAdminCategories,
  getQuestionSummary,
  getStudents,
  logoutAdmin,
  resetStudentPassword,
  reviewStudentSignup,
  updatePost,
  updateStudent,
  uploadImage,
  verifySession,
} from '../services/api';
import { formatDate } from '../utils/formatDate';
import useOffcanvas from '../utils/useOffcanvas';
import { adminSignInUrl, publicUrl } from '../utils/portals';

const RichTextEditor = lazy(() => import('../components/RichTextEditor'));
const QuestionBankPanel = lazy(() => import('../components/QuestionBankPanel'));

export default function DashboardPage() {
  const [posts, setPosts] = useState([]);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [activePanel, setActivePanel] = useState('overview');
  const [analytics, setAnalytics] = useState(null);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [overviewLoading, setOverviewLoading] = useState(true);
  const [overviewError, setOverviewError] = useState('');
  const [students, setStudents] = useState([]);
  const [loadingStudents, setLoadingStudents] = useState(false);
  const [logoutError, setLogoutError] = useState('');

  async function loadPosts() {
    try {
      await verifySession();
      const data = await getAdminPosts();
      setPosts(data.posts || []);
    } catch (requestError) {
      setError(requestError.message);
      if (requestError.status === 401)
        window.location.assign(adminSignInUrl());
    }
  }

  async function loadStudents() {
    setLoadingStudents(true);
    try {
      const data = await getStudents();
      setStudents(data.students || []);
    } finally {
      setLoadingStudents(false);
    }
  }

  useEffect(() => {
    verifySession()
      .then(() => Promise.all([
        getAdminPosts(), getStudents(), getQuestionSummary(),
        getAdminCategories('BLOG'), getAdminCategories('STUDY'),
      ]))
      .then(([postData, studentData, questions, blog, study]) => {
        setPosts(postData.posts || []);
        setStudents(studentData.students || []);
        setAnalytics({
          questions: questions.total,
          publishedQuestions: questions.published,
          premiumQuestions: questions.premium,
          blogCategories: blog.categories?.length ?? 0,
          clinicalTopics: study.categories?.filter((topic) => !topic.client_need).length ?? 0,
        });
      })
      .catch((requestError) => {
        setOverviewError(requestError.message);
        if (requestError.status === 401)
          window.location.assign(adminSignInUrl());
      })
      .finally(() => setOverviewLoading(false));
  }, []);

  useOffcanvas({
    open: sidebarOpen, setOpen: setSidebarOpen, panelId: 'admin-sidebar',
    triggerId: 'admin-menu-toggle', breakpoint: '(max-width: 900px)',
  });

  function selectPanel(panel) {
    setActivePanel(panel);
    setSidebarOpen(false);
    if (panel === 'users') {
      setError('');
      loadStudents().catch((failure) => setError(failure.message));
    }
  }

  async function logout() {
    setLogoutError('');
    try {
      await logoutAdmin();
      window.location.replace(adminSignInUrl());
    } catch (failure) {
      setLogoutError(failure.message);
    }
  }

  const filteredPosts = posts.filter((post) => {
    const term = search.toLowerCase();
    return (
      !term ||
      `${post.title} ${post.author_name || ''}`.toLowerCase().includes(term)
    );
  });

  return (
    <div className="dashboard">
      <aside className={`dashboard-sidebar ${sidebarOpen ? 'is-open' : ''}`} id="admin-sidebar">
        <div>
          <button className="offcanvas-close" data-drawer-close onClick={() => setSidebarOpen(false)} type="button" aria-label="Close admin menu">
            <ActionIcon name="close" />
          </button>
          <a className="dashboard-identity" href="/dashboard">
            <LogoMark />
            <span>
              <strong>CBRUCENCLEX</strong>
              <small>Admin Panel</small>
            </span>
          </a>
          <nav aria-label="Admin navigation" className="dashboard-nav">
            <button aria-current={activePanel === 'overview' ? 'page' : undefined} onClick={() => selectPanel('overview')} type="button">Dashboard</button>
            <button
              aria-current={activePanel === 'posts' ? 'page' : undefined}
              onClick={() => selectPanel('posts')}
              type="button"
            >
              Posts
            </button>
            <button aria-current={activePanel === 'categories' ? 'page' : undefined} onClick={() => selectPanel('categories')} type="button">Categories</button>
            <button aria-current={activePanel === 'study-topics' ? 'page' : undefined} onClick={() => selectPanel('study-topics')} type="button">Study Topics</button>
            <button
              aria-current={activePanel === 'questions' ? 'page' : undefined}
              onClick={() => selectPanel('questions')}
              type="button"
            >
              Questions
            </button>
            <button
              aria-current={activePanel === 'users' ? 'page' : undefined}
              onClick={() => selectPanel('users')}
              type="button"
            >
              Users
            </button>
            <button
              aria-current={activePanel === 'flashcards' ? 'page' : undefined}
              onClick={() => selectPanel('flashcards')}
              type="button"
            >
              Flashcards
            </button>
            <button aria-current={activePanel === 'audit-log' ? 'page' : undefined} onClick={() => selectPanel('audit-log')} type="button">Audit Log</button>
          </nav>
        </div>
        <div className="dashboard-account">
          <button aria-current={activePanel === 'account' ? 'page' : undefined} onClick={() => selectPanel('account')} type="button">Account</button>
          <a href={publicUrl('/blog')}>View public site</a>
          <button className="signout-button" onClick={logout} type="button">
            Logout
          </button>
        </div>
      </aside>
      <button
        aria-label="Close admin menu"
        className={`offcanvas-backdrop ${sidebarOpen ? 'is-visible' : ''}`}
        onClick={() => setSidebarOpen(false)}
        tabIndex={-1}
        type="button"
      />
      <main className="dashboard-content">
        {logoutError && <p className="error-text" role="alert">{logoutError}</p>}
        <div className="dashboard-mobile-header">
          <button
            aria-controls="admin-sidebar"
            aria-expanded={sidebarOpen}
            aria-label="Open admin menu"
            className="offcanvas-toggle"
            id="admin-menu-toggle"
            onClick={() => setSidebarOpen(true)}
            type="button"
          >
            <span className="offcanvas-menu-icon" aria-hidden="true"><i /><i /><i /></span>
          </button>
          <strong>Admin Panel</strong>
        </div>
        <div className="dashboard-content-inner">
          {activePanel === 'overview' ? (
            <AnalyticsPanel analytics={analytics} error={overviewError} loading={overviewLoading} posts={posts} selectPanel={selectPanel} students={students} />
          ) : activePanel === 'posts' ? (
            <PostsPanel
              error={error}
              filteredPosts={filteredPosts}
              loadPosts={loadPosts}
              search={search}
              setSearch={setSearch}
            />
          ) : activePanel === 'categories' ? (
            <CategoryPanel />
          ) : activePanel === 'study-topics' ? (
            <StudyCurriculumPanel />
          ) : activePanel === 'questions' ? (
            <Suspense fallback={<p className="empty-state" role="status">Loading Question Bank...</p>}>
              <QuestionBankPanel onManageTopics={() => selectPanel('study-topics')} />
            </Suspense>
          ) : activePanel === 'flashcards' ? (
            <FlashcardAdminPanel />
          ) : activePanel === 'account' ? (
            <AdminAccountPanel onSignOut={logout} />
          ) : activePanel === 'audit-log' ? (
            <AdminAuditPanel />
          ) : (
            <UsersPanel
              error={error}
              loadingStudents={loadingStudents}
              loadStudents={loadStudents}
              setError={setError}
              students={students}
            />
          )}
        </div>
      </main>
    </div>
  );
}

function AnalyticsPanel({ analytics, error, loading, posts, selectPanel, students }) {
  const publishedPosts = posts.filter((post) => post.status === 'published').length;
  const activeStudents = students.filter((student) => student.status === 'ACTIVE').length;
  const premiumStudents = students.filter((student) => student.accessTier === 'PREMIUM').length;
  const recentItems = [
    ...posts.map((post) => ({ id: `post-${post.id}`, label: post.title, meta: post.status === 'published' ? 'Post published' : 'Post saved as draft', date: post.published_at || post.created_at, panel: 'posts' })),
    ...students.map((student) => ({
      id: `student-${student.id}`, label: student.name, date: student.created_at, panel: 'users',
      meta: student.status === 'PENDING' ? 'Requested student access'
        : student.status === 'REJECTED' ? 'Student sign-up declined' : `${student.accessTier === 'PREMIUM' ? 'Premium' : 'Free'} student`,
    })),
  ].filter((item) => item.date).sort((a, b) => new Date(b.date) - new Date(a.date)).slice(0, 6);

  const cards = [
    { label: 'Total students', value: students.length, detail: `${activeStudents} active`, panel: 'users' },
    { label: 'Question bank', value: analytics?.questions ?? 0, detail: `${analytics?.publishedQuestions ?? 0} published`, panel: 'questions' },
    { label: 'Premium access', value: premiumStudents, detail: `${analytics?.premiumQuestions ?? 0} premium questions`, panel: 'users' },
    { label: 'Blog posts', value: posts.length, detail: `${publishedPosts} published`, panel: 'posts' },
  ];

  return (
    <section className="analytics-overview">
      <div className="dashboard-heading analytics-heading">
        <h1>Dashboard</h1>
        <button onClick={() => selectPanel('questions')} type="button">Manage questions</button>
      </div>
      {loading ? <p className="dashboard-panel overview-status" role="status">Loading dashboard…</p> : error ? (
        <p className="error-text" role="alert">{error}</p>
      ) : <>
      <div className="analytics-stat-grid">
        {cards.map((card) => (
          <button className="analytics-stat-card" key={card.label} onClick={() => selectPanel(card.panel)} type="button">
            <span>{card.label}</span><strong>{card.value.toLocaleString()}</strong><small>{card.detail}</small>
          </button>
        ))}
      </div>
      <div className="analytics-detail-grid">
        <article className="dashboard-panel analytics-activity">
          <header><h2>Recent activity</h2></header>
          {recentItems.length ? <div className="analytics-activity-list">
            {recentItems.map((item) => <button key={item.id} onClick={() => selectPanel(item.panel)} type="button">
              <i aria-hidden="true" /><span><strong>{item.label}</strong><small>{item.meta}</small></span><time dateTime={item.date}>{formatDate(item.date)}</time>
            </button>)}
          </div> : <p className="empty-state">Activity will appear as content and students are added.</p>}
        </article>
        <aside className="dashboard-panel analytics-content-health">
          <header><h2>Content library</h2></header>
          <div><span>Clinical topics</span><strong>{analytics.clinicalTopics}</strong></div>
          <div><span>Blog categories</span><strong>{analytics.blogCategories}</strong></div>
          <button onClick={() => selectPanel('study-topics')} type="button">Manage study topics</button>
        </aside>
      </div>
      </>}
    </section>
  );
}

function PostsPanel({ error, filteredPosts, loadPosts, search, setSearch }) {
  const requestConfirmation = useConfirmation();
  const [editor, setEditor] = useState(null);

  function closeEditor() {
    setEditor(null);
    editor.trigger.focus();
  }

  function confirmPostDeletion(post, trigger) {
    requestConfirmation(trigger, {
      title: 'Delete this post?',
      description: `This will permanently delete “${post.title}” and its comments.`,
      confirmLabel: 'Delete post',
      pendingLabel: 'Deleting…',
      destructive: true,
      onConfirm: async () => {
        await deletePost(post.id);
        await loadPosts();
      },
    });
  }

  return (
    <>
      <div className="dashboard-heading">
        <h1>Manage Posts</h1>
        <button aria-haspopup="dialog" onClick={(event) => setEditor({ post: null, trigger: event.currentTarget })} type="button">
          Add New Post
        </button>
      </div>
      {error && <p className="error-text">{error}</p>}
      <section className="dashboard-panel">
        <div className="dashboard-search">
          <span>Search</span>
          <input
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search posts by title or author..."
            value={search}
          />
        </div>
        <div className="dashboard-table-wrap">
          <table className="dashboard-table">
            <thead>
              <tr>
                <th>Title</th>
                <th>Author</th>
                <th>Date Published</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredPosts.map((post) => (
                <tr key={post.id}>
                  <td>{post.title}</td>
                  <td>{post.author_name || 'Admin'}</td>
                  <td>{formatDate(post.published_at || post.created_at)}</td>
                  <td>
                    <span className={`status ${post.status}`}>
                      {post.status}
                    </span>
                  </td>
                  <td>
                    <div className="dashboard-actions">
                      <button
                        aria-haspopup="dialog"
                        aria-label={`Edit ${post.title}`}
                        className="icon-button"
                        onClick={(event) => setEditor({ post, trigger: event.currentTarget })}
                        title="Edit post"
                        type="button"
                      >
                        <ActionIcon name="edit" />
                      </button>
                      <button
                        aria-haspopup="dialog"
                        aria-label={`Delete ${post.title}`}
                        className="delete-action"
                        onClick={(event) => confirmPostDeletion(post, event.currentTarget)}
                        title="Delete post"
                        type="button"
                      >
                        <ActionIcon name="delete" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {!filteredPosts.length && (
            <p className="empty-state">No posts found.</p>
          )}
        </div>
        <div className="dashboard-pagination">
          <button type="button">Previous</button>
          <button className="active" type="button">
            1
          </button>
          <button type="button">Next</button>
        </div>
      </section>
      {editor && (
        <PostEditor
          onClose={closeEditor}
          onSaved={() => {
            closeEditor();
            loadPosts();
          }}
          post={editor.post}
        />
      )}
    </>
  );
}

function PostEditor({ onClose, onSaved, post }) {
  const [form, setForm] = useState(() => ({
    title: post?.title ?? '',
    excerpt: post?.excerpt ?? '',
    content: post?.content ?? '',
    category: post?.category ?? '',
    featured_image: post?.featured_image ?? '',
    status: post?.status ?? 'draft',
    featured: post?.featured ?? false,
  }));
  const [categories, setCategories] = useState([]);
  const [categoryError, setCategoryError] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const busy = uploading || saving;
  const setField = (field, value) => setForm((current) => ({ ...current, [field]: value }));
  const hasUnlistedCategory = form.category && !categories.some((category) => category.name === form.category);

  useEffect(() => {
    let active = true;
    getAdminCategories('BLOG')
      .then(({ categories: items }) => { if (active) setCategories(items || []); })
      .catch((failure) => { if (active) setCategoryError(failure.message); });
    return () => { active = false; };
  }, []);

  async function submitPost(event) {
    event.preventDefault();
    if (busy) return;
    if (!form.content.trim()) {
      setError('Enter the post content.');
      return;
    }
    setSaving(true);
    setError('');
    const payload = {
      ...form,
      category: form.category || null,
      featured_image: form.featured_image || null,
    };
    try {
      if (post) {
        await updatePost(post.id, {
          ...payload,
          slug: post.slug,
          status: form.status === post.status ? undefined : form.status,
        });
      } else {
        await createPost(payload);
      }
      onSaved();
    } catch (failure) {
      setError(failure.message);
      setSaving(false);
    }
  }

  async function selectImage(event) {
    const input = event.currentTarget;
    const file = input.files?.[0];
    if (!file) return;
    setError('');
    setUploading(true);
    try {
      const uploaded = await uploadImage(file);
      setField('featured_image', uploaded.path);
    } catch (failure) {
      setError(failure.message);
    } finally {
      setUploading(false);
      input.value = '';
    }
  }

  return (
    <div className="admin-modal-backdrop">
      <form aria-labelledby="post-editor-title" aria-modal="true" className="admin-modal post-editor" onSubmit={submitPost} role="dialog">
        <div className="modal-heading">
          <div><span className="category-label">Blog post</span><h2 id="post-editor-title">{post ? 'Edit Post' : 'Add New Post'}</h2></div>
          <button aria-label="Close post editor" className="modal-close-button" disabled={busy} onClick={onClose} title="Close" type="button"><ActionIcon name="close" /></button>
        </div>
        {error && <p className="error-text" role="alert">{error}</p>}
        {categoryError && <p className="error-text" role="status">Unable to load categories. {categoryError}</p>}
        <div className="post-form-grid">
          <label className="full-field">Title<input autoFocus required value={form.title} onChange={(event) => setField('title', event.target.value)} placeholder="Post title" /></label>
          <label>
            Category
            <select value={form.category} onChange={(event) => setField('category', event.target.value)}>
              <option value="">No category</option>
              {hasUnlistedCategory && <option value={form.category}>{form.category}</option>}
              {categories.map((category) => <option key={category.id} value={category.name}>{category.name}</option>)}
            </select>
          </label>
          <label>Status<select value={form.status} onChange={(event) => setField('status', event.target.value)}><option value="draft">Draft</option><option value="published">Published</option></select></label>
          <label className="full-field">Excerpt<textarea value={form.excerpt} onChange={(event) => setField('excerpt', event.target.value)} placeholder="A short summary shown on the blog page" /></label>
          <Suspense fallback={<p className="full-field" role="status">Loading content editor…</p>}>
            <RichTextEditor
              className="full-field post-content-field"
              disabled={saving}
              label="Content"
              onChange={(value) => setField('content', value)}
              placeholder="Write the article content…"
              value={form.content}
            />
          </Suspense>
          <fieldset className="post-image-field full-field">
            <legend>Featured image <span>Optional</span></legend>
            {form.featured_image && (
              <div className="post-image-preview-wrap">
                <PostImage
                  alt="Post preview"
                  className="post-image-preview"
                  fallback={<p className="form-note" role="status">Featured image unavailable. Upload a replacement.</p>}
                  src={form.featured_image}
                />
                <button aria-label="Remove featured image" className="modal-icon-delete" disabled={uploading || saving} onClick={() => setField('featured_image', '')} title="Remove image" type="button"><ActionIcon name="delete" size={17} /></button>
              </div>
            )}
            <label className="modal-upload-control">
              <input accept="image/jpeg,image/png,image/gif,image/webp" disabled={uploading || saving} onChange={selectImage} type="file" />
              <span className="secondary-button"><ButtonLoader loading={uploading} loadingText="Uploading image...">{form.featured_image ? 'Replace image' : 'Upload featured image'}</ButtonLoader></span>
            </label>
            <small>JPEG, PNG, GIF, or WebP. Maximum size 5 MB.</small>
          </fieldset>
          <label className="post-featured-toggle"><input checked={form.featured} onChange={(event) => setField('featured', event.target.checked)} type="checkbox" /> Feature this post</label>
        </div>
        <div className="question-editor-actions">
          <button className="secondary-button" disabled={busy} onClick={onClose} type="button">Cancel</button>
          <button className="modal-primary-button" aria-busy={saving} disabled={busy} type="submit">
            <ButtonLoader loading={saving} loadingText="Saving...">
              {post ? 'Save Changes' : form.status === 'published' ? 'Publish Post' : 'Save Draft'}
            </ButtonLoader>
          </button>
        </div>
      </form>
    </div>
  );
}

function UsersPanel({ error, loadingStudents, loadStudents, setError, students }) {
  const requestConfirmation = useConfirmation();
  const [studentAction, setStudentAction] = useState({ type: '', id: null });
  const [notice, setNotice] = useState('');
  const pending = students.filter((student) => student.status === 'PENDING');
  const enrolled = students.filter((student) => student.status !== 'PENDING');
  const busy = studentAction.id !== null || loadingStudents;

  async function review(student, decision) {
    setError('');
    setNotice('');
    setStudentAction({ type: decision, id: student.id });
    try {
      await reviewStudentSignup(student.id, decision);
      setNotice(`${student.name}’s sign-up was ${decision === 'approve' ? 'approved' : 'declined'}.`);
      try {
        await loadStudents();
      } catch {
        setError('The request was updated. Refresh the student list to see the change.');
      }
    } catch (failure) {
      if (decision === 'reject') throw failure;
      setError(failure.message);
    } finally {
      setStudentAction({ type: '', id: null });
    }
  }

  function confirmDecline(student, trigger) {
    requestConfirmation(trigger, {
      title: 'Decline this sign-up request?',
      description: `${student.name} will be unable to sign in to the student portal.`,
      confirmLabel: 'Decline request',
      pendingLabel: 'Declining…',
      destructive: true,
      onConfirm: () => review(student, 'reject'),
    });
  }

  function confirmStudentRemoval(student, trigger) {
    requestConfirmation(trigger, {
      title: 'Remove this student?',
      description: `This will permanently delete ${student.name}’s account and study history.`,
      confirmLabel: 'Remove student',
      pendingLabel: 'Removing…',
      destructive: true,
      onConfirm: async () => {
        setError('');
        setNotice('');
        await deleteStudent(student.id);
        try {
          await loadStudents();
        } catch {
          setError('Student removed. Refresh the list to see the change.');
        }
      },
    });
  }

  function resetPassword(student, trigger) {
    requestConfirmation(trigger, {
      title: 'Send a password reset code?',
      description: `A reset code will be emailed to ${student.email}.`,
      confirmLabel: 'Send reset code',
      pendingLabel: 'Sending…',
      onConfirm: async () => {
        setError('');
        setNotice('');
        await resetStudentPassword(student.id);
        setNotice('Password reset code sent.');
      },
    });
  }

  async function changeAccess(student) {
    const nextTier = student.accessTier === 'PREMIUM' ? 'FREE' : 'PREMIUM';
    setStudentAction({ type: 'access', id: student.id });
    try {
      await updateStudent(student.id, { accessTier: nextTier, premiumUntil: null });
      await loadStudents();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setStudentAction({ type: '', id: null });
    }
  }

  return (
    <>
      <div className="dashboard-heading">
        <div>
          <h1>Manage Students</h1>
          <p>Review Google sign-up requests and manage access to the question bank.</p>
        </div>
        <button className="secondary-button" aria-busy={loadingStudents} disabled={busy} onClick={() => {
          setError('');
          loadStudents().catch((failure) => setError(failure.message));
        }} type="button">
          <ButtonLoader loading={loadingStudents} loadingText="Refreshing…">Refresh students</ButtonLoader>
        </button>
      </div>
      {error && <p className="error-text" role="alert">{error}</p>}
      {notice && <p className="success-text" role="status">{notice}</p>}
      <section className="dashboard-panel student-approval-panel" aria-labelledby="student-approvals-heading">
        <h2 id="student-approvals-heading">Pending approvals{pending.length > 0 && ` (${pending.length})`}</h2>
        {pending.length ? (
          <ul className="student-approval-list">
            {pending.map((student) => {
              const action = studentAction.id === student.id ? studentAction.type : '';
              return (
                <li key={student.id}>
                  <div>
                    <strong>{student.name}</strong>
                    <span>{student.email}</span>
                    <small>Requested {formatDate(student.created_at)}</small>
                  </div>
                  <div className="student-approval-actions">
                    <button type="button" disabled={busy} aria-busy={action === 'approve'} onClick={() => review(student, 'approve')}>
                      <ButtonLoader loading={action === 'approve'} loadingText="Approving…">Approve</ButtonLoader>
                    </button>
                    <button aria-haspopup="dialog" className="secondary-button" type="button" disabled={busy} onClick={(event) => confirmDecline(student, event.currentTarget)}>
                      Decline
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        ) : <p>{loadingStudents ? 'Checking for requests…' : 'No student sign-ups are waiting for approval.'}</p>}
      </section>
      <section className="dashboard-panel users-panel">
        <div className="users-summary">
          <div>
            <span>Total students</span>
            <strong>{students.length}</strong>
          </div>
          <div>
            <span>Active accounts</span>
            <strong>
              {students.filter((student) => student.status === 'ACTIVE').length}
            </strong>
          </div>
          <div>
            <span>Premium students</span>
            <strong>{students.filter((student) => student.accessTier === 'PREMIUM').length}</strong>
          </div>
        </div>
        <div className="dashboard-table-wrap">
          <table className="dashboard-table users-table admin-record-table">
            <thead>
              <tr>
                <th scope="col">Student</th>
                <th className="record-desktop" scope="col">Email</th>
                <th className="record-desktop" scope="col">Created</th>
                <th className="record-desktop" scope="col">Status</th>
                <th className="record-desktop" scope="col">Plan</th>
                <th scope="col">Actions</th>
              </tr>
            </thead>
            <tbody>
              {enrolled.map((student) => {
                const active = student.status === 'ACTIVE';
                const premium = student.accessTier === 'PREMIUM';
                const created = formatDate(student.created_at);
                const busyAction = studentAction.id === student.id ? studentAction.type : '';
                const status = <span className={`status ${active ? 'published' : 'draft'}`}>{active ? 'Active' : student.status === 'REJECTED' ? 'Declined' : 'Disabled'}</span>;
                const plan = (
                  <>
                    <span className={`access-tier ${premium ? 'premium' : 'free'}`}>
                      {premium && <ActionIcon name="diamond" size={12} />}
                      {premium ? 'Premium' : 'Free'}
                    </span>
                    {student.premiumUntil && <small className="access-expiry">Until {formatDate(student.premiumUntil)}</small>}
                  </>
                );
                const secondaryActions = (
                  <>
                    {student.status === 'ACTIVE' && student.signInMethod !== 'google' && <button
                      aria-haspopup="dialog"
                      disabled={studentAction.id !== null}
                      onClick={(event) => resetPassword(student, event.currentTarget)}
                      type="button"
                    >
                      Send reset code
                    </button>}
                    <button
                      aria-haspopup="dialog"
                      aria-label={`Remove ${student.name}`}
                      className="delete-action"
                      disabled={studentAction.id !== null}
                      onClick={(event) => confirmStudentRemoval(student, event.currentTarget)}
                      title="Remove student"
                      type="button"
                    >
                      <ActionIcon name="delete" />
                      <span className="record-mobile">Remove student</span>
                    </button>
                  </>
                );
                return (
                  <tr key={student.id}>
                    <td>
                      <div className="student-cell">
                        <span aria-hidden="true">{student.name.split(' ').map((part) => part[0]).join('').slice(0, 2)}</span>
                        <strong>{student.name}</strong>
                      </div>
                      <div className="record-mobile admin-record-status">{status}</div>
                      <AdminRecordDetails fields={[
                        ['Email', student.email], ['Created', created], ['Plan', plan], ['Sign-in', student.signInMethod === 'google' ? 'Google' : 'Password'],
                      ]}>
                        {secondaryActions}
                      </AdminRecordDetails>
                    </td>
                    <td className="record-desktop">{student.email}</td>
                    <td className="record-desktop">{created}</td>
                    <td className="record-desktop">{status}</td>
                    <td className="record-desktop">{plan}</td>
                    <td>
                      <div className="dashboard-actions">
                        {active && <button
                          aria-busy={busyAction === 'access'}
                          className="admin-record-action"
                          disabled={studentAction.id !== null}
                          onClick={() => changeAccess(student)}
                          type="button"
                        >
                          <ButtonLoader loading={busyAction === 'access'} loadingText="Updating...">{premium ? 'Set free' : 'Make premium'}</ButtonLoader>
                        </button>}
                        <div className="record-desktop admin-record-actions">{secondaryActions}</div>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {!enrolled.length && <p className="empty-state">No reviewed student accounts yet.</p>}
        </div>
      </section>
    </>
  );
}
