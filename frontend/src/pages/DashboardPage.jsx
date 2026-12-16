import { useEffect, useState } from 'react';
import LogoMark from '../components/LogoMark';
import CategoryPanel from '../components/CategoryPanel';
import FlashcardAdminPanel from '../components/FlashcardAdminPanel';
import QuestionBankPanel from '../components/QuestionBankPanel';
import StudyCurriculumPanel from '../components/StudyCurriculumPanel';
import ButtonLoader from '../components/ButtonLoader';
import ActionIcon from '../components/ActionIcon';
import AdminAccountPanel from '../components/AdminAccountPanel';
import AdminAuditPanel from '../components/AdminAuditPanel';
import AdminRecordDetails from '../components/AdminRecordDetails';
import {
  createPost,
  createStudent as createStudentAccount,
  deletePost,
  deleteStudent,
  getAdminPosts,
  getAdminCategories,
  getQuestions,
  getStudyDomains,
  getStudents,
  resetStudentPassword,
  updateStudent,
  uploadImage,
  verifySession,
} from '../services/api';
import { formatDate } from '../utils/formatDate';
import useOffcanvas from '../utils/useOffcanvas';
import { adminSignInUrl, publicUrl } from '../utils/portals';

export default function DashboardPage() {
  const [posts, setPosts] = useState([]);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [activePanel, setActivePanel] = useState('overview');
  const [analytics, setAnalytics] = useState(null);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [overviewLoading, setOverviewLoading] = useState(true);
  const [overviewError, setOverviewError] = useState('');
  const [showCreateUser, setShowCreateUser] = useState(false);
  const [students, setStudents] = useState([]);
  const [creatingStudent, setCreatingStudent] = useState(false);
  const [studentForm, setStudentForm] = useState({
    name: '',
    email: '',
    password: '',
    accessTier: 'FREE',
    premiumUntil: '',
  });

  async function loadPosts() {
    try {
      await verifySession();
      const data = await getAdminPosts();
      setPosts(data.posts || []);
    } catch (requestError) {
      setError(requestError.message);
      if (requestError.message.toLowerCase().includes('token'))
        window.location.assign(adminSignInUrl());
    }
  }

  async function loadStudents() {
    const data = await getStudents();
    setStudents(data.students || []);
  }

  useEffect(() => {
    verifySession()
      .then(() => Promise.all([
        getAdminPosts(), getStudents(),
        getQuestions('page=1&limit=1'), getQuestions('page=1&limit=1&status=PUBLISHED'),
        getQuestions('page=1&limit=1&accessTier=PREMIUM'),
        getAdminCategories('BLOG'), getAdminCategories('STUDY'), getStudyDomains(),
      ]))
      .then(([postData, studentData, allQuestions, published, premium, blog, study, domains]) => {
        setPosts(postData.posts || []);
        setStudents(studentData.students || []);
        setAnalytics({
          questions: allQuestions.pagination?.total ?? 0,
          publishedQuestions: published.pagination?.total ?? 0,
          premiumQuestions: premium.pagination?.total ?? 0,
          blogCategories: blog.categories?.length ?? 0,
          studyTopics: study.categories?.length ?? 0,
          studyDomains: domains.domains?.length ?? 0,
        });
      })
      .catch((requestError) => {
        setOverviewError(requestError.message);
        if (requestError.message.toLowerCase().includes('token'))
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
  }

  function logout() {
    localStorage.removeItem('authToken');
    localStorage.removeItem('user');
    window.location.assign(adminSignInUrl());
  }

  async function createStudent(event) {
    event.preventDefault();
    setCreatingStudent(true);
    setError('');
    try {
      await createStudentAccount({
        ...studentForm,
        premiumUntil: studentForm.accessTier === 'PREMIUM' && studentForm.premiumUntil
          ? new Date(`${studentForm.premiumUntil}T23:59:59.999Z`).toISOString()
          : null,
      });
      await loadStudents();
      setStudentForm({ name: '', email: '', password: '', accessTier: 'FREE', premiumUntil: '' });
      setShowCreateUser(false);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setCreatingStudent(false);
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
          <button onClick={logout} type="button">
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
            <QuestionBankPanel />
          ) : activePanel === 'flashcards' ? (
            <FlashcardAdminPanel />
          ) : activePanel === 'account' ? (
            <AdminAccountPanel onSignOut={logout} />
          ) : activePanel === 'audit-log' ? (
            <AdminAuditPanel />
          ) : (
            <UsersPanel
              createStudent={createStudent}
              creatingStudent={creatingStudent}
              error={error}
              setShowCreateUser={setShowCreateUser}
              setStudentForm={setStudentForm}
              showCreateUser={showCreateUser}
              studentForm={studentForm}
              students={students}
              loadStudents={loadStudents}
              setError={setError}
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
    ...students.map((student) => ({ id: `student-${student.id}`, label: student.name, meta: `${student.accessTier === 'PREMIUM' ? 'Premium' : 'Free'} student joined`, date: student.created_at, panel: 'users' })),
  ].filter((item) => item.date).sort((a, b) => new Date(b.date) - new Date(a.date)).slice(0, 6);

  const cards = [
    { label: 'Total students', value: students.length, detail: `${activeStudents} active`, panel: 'users', tone: 'blurple' },
    { label: 'Question bank', value: analytics?.questions ?? 0, detail: `${analytics?.publishedQuestions ?? 0} published`, panel: 'questions', tone: 'mint' },
    { label: 'Premium access', value: premiumStudents, detail: `${analytics?.premiumQuestions ?? 0} premium questions`, panel: 'users', tone: 'pink' },
    { label: 'Blog posts', value: posts.length, detail: `${publishedPosts} published`, panel: 'posts', tone: 'yellow' },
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
          <button className={`analytics-stat-card ${card.tone}`} key={card.label} onClick={() => selectPanel(card.panel)} type="button">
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
          <div><span>Study domains</span><strong>{analytics.studyDomains}</strong></div>
          <div><span>Study topics</span><strong>{analytics.studyTopics}</strong></div>
          <div><span>Blog categories</span><strong>{analytics.blogCategories}</strong></div>
          <button onClick={() => selectPanel('study-topics')} type="button">Manage curriculum</button>
        </aside>
      </div>
      </>}
    </section>
  );
}

function PostsPanel({ error, filteredPosts, loadPosts, search, setSearch }) {
  const [showEditor, setShowEditor] = useState(false);
  const [categories, setCategories] = useState([]);
  const [editorError, setEditorError] = useState('');
  const [saving, setSaving] = useState(false);
  const [deletingPostId, setDeletingPostId] = useState(null);
  const [postForm, setPostForm] = useState({
    title: '',
    excerpt: '',
    content: '',
    category: '',
    featured_image: '',
    status: 'draft',
    featured: false,
  });

  async function openEditor() {
    setEditorError('');
    try {
      const data = await getAdminCategories('BLOG');
      setCategories(data.categories || []);
    } catch (requestError) {
      setEditorError(requestError.message);
    }
    setShowEditor(true);
  }

  async function submitPost(event) {
    event.preventDefault();
    setSaving(true);
    setEditorError('');
    try {
      await createPost({
        ...postForm,
        category: postForm.category || null,
        featured_image: postForm.featured_image || null,
      });
      setPostForm({
        title: '', excerpt: '', content: '', category: '',
        featured_image: '', status: 'draft', featured: false,
      });
      setShowEditor(false);
      await loadPosts();
    } catch (requestError) {
      setEditorError(requestError.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <div className="dashboard-heading">
        <h1>Manage Posts</h1>
        <button onClick={openEditor} type="button">Add New Post</button>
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
                      <button aria-label={`Edit ${post.title}`} className="icon-button" title="Edit post" type="button">
                        <ActionIcon name="edit" />
                      </button>
                      <button
                        aria-busy={deletingPostId === post.id}
                        className="delete-action"
                        disabled={deletingPostId !== null}
                        onClick={async () => {
                          if (window.confirm('Delete this post?')) {
                            setDeletingPostId(post.id);
                            try {
                              await deletePost(post.id);
                              await loadPosts();
                            } finally {
                              setDeletingPostId(null);
                            }
                          }
                        }}
                        title="Delete post"
                        type="button"
                      >
                        <ButtonLoader loading={deletingPostId === post.id} loadingText="Deleting..."><ActionIcon name="delete" /></ButtonLoader>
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
      {showEditor && (
        <PostEditor
          categories={categories}
          error={editorError}
          form={postForm}
          onClose={() => setShowEditor(false)}
          onSubmit={submitPost}
          saving={saving}
          setForm={setPostForm}
        />
      )}
    </>
  );
}

function PostEditor({ categories, error, form, onClose, onSubmit, saving, setForm }) {
  const setField = (field, value) => setForm({ ...form, [field]: value });
  const [uploading, setUploading] = useState(false);
  async function selectImage(event) {
    const file = event.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try { const uploaded = await uploadImage(file); setField('featured_image', uploaded.path); }
    catch (uploadError) { window.alert(uploadError.message); }
    finally { setUploading(false); event.target.value = ''; }
  }
  return (
    <div className="admin-modal-backdrop">
      <form className="admin-modal post-editor" onSubmit={onSubmit}>
        <div className="modal-heading">
          <div><span className="category-label">Blog post</span><h2>Add New Post</h2></div>
          <button aria-label="Close post editor" className="modal-close-button" disabled={saving} onClick={onClose} title="Close" type="button"><ActionIcon name="close" /></button>
        </div>
        {error && <p className="error-text">{error}</p>}
        <div className="post-form-grid">
          <label className="full-field">Title<input autoFocus required value={form.title} onChange={(event) => setField('title', event.target.value)} placeholder="Post title" /></label>
          <label>Category<select value={form.category} onChange={(event) => setField('category', event.target.value)}><option value="">No category</option>{categories.map((category) => <option key={category.id || category.name} value={category.name}>{category.name}</option>)}</select></label>
          <label>Status<select value={form.status} onChange={(event) => setField('status', event.target.value)}><option value="draft">Draft</option><option value="published">Published</option></select></label>
          <label className="full-field">Excerpt<textarea value={form.excerpt} onChange={(event) => setField('excerpt', event.target.value)} placeholder="A short summary shown on the blog page" /></label>
          <label className="full-field">Content<textarea className="post-content-input" required value={form.content} onChange={(event) => setField('content', event.target.value)} placeholder="Write the article content..." /></label>
          <fieldset className="post-image-field full-field">
            <legend>Featured image <span>Optional</span></legend>
            {form.featured_image && (
              <div className="post-image-preview-wrap">
                <img className="post-image-preview" src={form.featured_image} alt="Post preview" />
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
        <div className="question-editor-actions"><button className="secondary-button" disabled={saving} onClick={onClose} type="button">Cancel</button><button className="modal-primary-button" aria-busy={saving} disabled={saving} type="submit"><ButtonLoader loading={saving} loadingText="Saving...">{form.status === 'published' ? 'Publish Post' : 'Save Draft'}</ButtonLoader></button></div>
      </form>
    </div>
  );
}

function UsersPanel({
  createStudent,
  creatingStudent,
  error,
  loadStudents,
  setError,
  setShowCreateUser,
  setStudentForm,
  showCreateUser,
  studentForm,
  students,
}) {
  const [studentAction, setStudentAction] = useState({ type: '', id: null });

  async function removeStudent(student) {
    if (!window.confirm(`Remove ${student.name}'s account and study history?`))
      return;
    setStudentAction({ type: 'remove', id: student.id });
    try {
      await deleteStudent(student.id);
      await loadStudents();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setStudentAction({ type: '', id: null });
    }
  }

  async function resetPassword(student) {
    const password = window.prompt(
      `Enter a new temporary password for ${student.name}`,
    );
    if (!password) return;
    setStudentAction({ type: 'reset', id: student.id });
    try {
      await resetStudentPassword(student.id, password);
      window.alert('Password updated successfully.');
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setStudentAction({ type: '', id: null });
    }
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
          <p>Create and control access to the student question bank.</p>
        </div>
        <button onClick={() => setShowCreateUser(true)} type="button">
          Add New Student
        </button>
      </div>
      {error && <p className="error-text">{error}</p>}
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
              {students.map((student) => {
                const active = student.status === 'ACTIVE';
                const premium = student.accessTier === 'PREMIUM';
                const created = formatDate(student.created_at);
                const busyAction = studentAction.id === student.id ? studentAction.type : '';
                const status = <span className={`status ${active ? 'published' : 'draft'}`}>{active ? 'Active' : 'Disabled'}</span>;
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
                    <button
                      aria-busy={busyAction === 'reset'}
                      disabled={studentAction.id !== null}
                      onClick={() => resetPassword(student)}
                      type="button"
                    >
                      <ButtonLoader loading={busyAction === 'reset'} loadingText="Resetting...">Reset password</ButtonLoader>
                    </button>
                    <button
                      aria-busy={busyAction === 'remove'}
                      aria-label={`Remove ${student.name}`}
                      className="delete-action"
                      disabled={studentAction.id !== null}
                      onClick={() => removeStudent(student)}
                      title="Remove student"
                      type="button"
                    >
                      <ButtonLoader loading={busyAction === 'remove'} loadingText="Removing...">
                        <ActionIcon name="delete" />
                        <span className="record-mobile">Remove student</span>
                      </ButtonLoader>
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
                        ['Email', student.email], ['Created', created], ['Plan', plan],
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
                        <button
                          aria-busy={busyAction === 'access'}
                          className="admin-record-action"
                          disabled={studentAction.id !== null}
                          onClick={() => changeAccess(student)}
                          type="button"
                        >
                          <ButtonLoader loading={busyAction === 'access'} loadingText="Updating...">{premium ? 'Set free' : 'Make premium'}</ButtonLoader>
                        </button>
                        <div className="record-desktop admin-record-actions">{secondaryActions}</div>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
      {showCreateUser && (
        <CreateStudentModal
          createStudent={createStudent}
          creatingStudent={creatingStudent}
          setShowCreateUser={setShowCreateUser}
          setStudentForm={setStudentForm}
          studentForm={studentForm}
        />
      )}
    </>
  );
}

function CreateStudentModal({
  createStudent,
  creatingStudent,
  setShowCreateUser,
  setStudentForm,
  studentForm,
}) {
  return (
    <div className="admin-modal-backdrop">
      <form className="admin-modal stacked-form" onSubmit={createStudent}>
        <div className="modal-heading">
          <div>
            <span className="category-label">Student account</span>
            <h2>Add New Student</h2>
          </div>
          <button aria-label="Close student editor" className="modal-close-button" disabled={creatingStudent} onClick={() => setShowCreateUser(false)} title="Close" type="button">
            <ActionIcon name="close" />
          </button>
        </div>
        <label>
          Full name
          <input
            required
            value={studentForm.name}
            onChange={(event) =>
              setStudentForm({ ...studentForm, name: event.target.value })
            }
            placeholder="Student name"
          />
        </label>
        <label>
          Email address
          <input
            required
            type="email"
            value={studentForm.email}
            onChange={(event) =>
              setStudentForm({ ...studentForm, email: event.target.value })
            }
            placeholder="student@example.com"
          />
        </label>
        <label>
          Temporary password
          <input
            required
            minLength="8"
            type="password"
            value={studentForm.password}
            onChange={(event) =>
              setStudentForm({ ...studentForm, password: event.target.value })
            }
            placeholder="Minimum 8 characters"
          />
        </label>
        <label>
          Access tier
          <select
            value={studentForm.accessTier}
            onChange={(event) => setStudentForm({ ...studentForm, accessTier: event.target.value, premiumUntil: event.target.value === 'FREE' ? '' : studentForm.premiumUntil })}
          >
            <option value="FREE">Free</option>
            <option value="PREMIUM">Premium</option>
          </select>
        </label>
        {studentForm.accessTier === 'PREMIUM' && <label>
          Premium end date <span>Optional</span>
          <input
            min={new Date().toISOString().split('T')[0]}
            type="date"
            value={studentForm.premiumUntil}
            onChange={(event) => setStudentForm({ ...studentForm, premiumUntil: event.target.value })}
          />
        </label>}
        <p>
          The student will use these credentials to access the Question Bank.
        </p>
        <button aria-busy={creatingStudent} disabled={creatingStudent} type="submit"><ButtonLoader loading={creatingStudent} loadingText="Creating account...">Create Student Account</ButtonLoader></button>
      </form>
    </div>
  );
}
