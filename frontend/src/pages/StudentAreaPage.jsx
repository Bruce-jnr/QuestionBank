import { useEffect, useRef, useState } from 'react';
import LogoMark from '../components/LogoMark';
import ButtonLoader from '../components/ButtonLoader';
import ActionIcon from '../components/ActionIcon';
import FlashcardStudyPanel from '../components/FlashcardStudyPanel';
import { useConfirmation } from '../components/confirmation';
import { clientNeeds, displayTopic, questionTypes } from '../data/studyQuestions';
import { StudyGuideContent } from './StudyGuidePage';
import {
  deleteExamSession,
  getStudyTopics,
  getQuestionAvailability,
  getStudentHistory,
  getStudentPerformance,
  logoutStudent,
  startExamSession,
  verifyStudentSession,
} from '../services/api';
import { formatDate } from '../utils/formatDate';
import useOffcanvas from '../utils/useOffcanvas';
import { studentSignInUrl } from '../utils/portals';

function sessionFocus(session) {
  if (!session.topicName) return displayTopic(session.clientNeed);
  return session.clientNeed ? `${session.topicName} · ${displayTopic(session.clientNeed)}` : session.topicName;
}

function StudentNavIcon({ name }) {
  const paths = {
    study: 'M4 19.5V5.8A2.8 2.8 0 0 1 6.8 3H20v16H6.8A2.8 2.8 0 0 0 4 21.8m0-2.3A2.8 2.8 0 0 1 6.8 17H20M8 7h8M8 11h6',
    performance: 'M4 20V10m6 10V4m6 16v-7m4 7H2',
    history: 'M12 7v5l3 2m6-2a9 9 0 1 1-3-6.7M21 3v6h-6',
    videos: 'M4 5h12v14H4zM16 9l4-2v10l-4-2z',
    flashcards: 'M6 5h14v12H6zM16 21H2V9m8 1h6m-6 3h4',
    guides: 'M5 4.5A3.5 3.5 0 0 1 8.5 8H12v13H8.5A3.5 3.5 0 0 0 5 17.5zm14 0A3.5 3.5 0 0 0 15.5 8H12v13h3.5a3.5 3.5 0 0 1 3.5-3.5z',
  };
  return <svg aria-hidden="true" className="student-nav-icon" fill="none" viewBox="0 0 24 24"><path d={paths[name]} /></svg>;
}

function redirectToStudentSignIn() {
  const { pathname, search, hash } = window.location;
  window.location.replace(studentSignInUrl(pathname + search + hash));
}

export default function StudentAreaPage() {
  const [student, setStudent] = useState(null);
  const [verificationError, setVerificationError] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    verifyStudentSession(signal)
      .then(({ student: account }) => {
        if (signal.aborted) return;
        if (!account) throw new Error('Unable to verify your student session.');
        setStudent(account);
      })
      .catch((failure) => {
        if (signal.aborted) return;
        if ([401, 403].includes(failure.status)) redirectToStudentSignIn();
        else setVerificationError('Unable to verify your student session. Please try again.');
      });
    return () => controller.abort();
  }, []);

  if (student) return <StudentDashboard student={student} />;

  return (
    <main className="auth-page">
      {verificationError ? (
        <>
          <p className="empty-state" role="alert">{verificationError}</p>
          <button className="primary-button" onClick={() => window.location.reload()} type="button">Try again</button>
        </>
      ) : (
        <p className="empty-state" role="status">Checking your session…</p>
      )}
    </main>
  );
}

function StudentDashboard({ student }) {
  const requestConfirmation = useConfirmation();
  const activeView =
    new URLSearchParams(window.location.search).get('view') || 'dashboard';
  const showingStudyGuides = activeView === 'study-guides';
  const showingFlashcards = activeView === 'flashcards';
  const [performance, setPerformance] = useState({
    questionsAnswered: 0,
    completedSessions: 0,
    accuracy: 0,
    categories: [],
  });
  const [history, setHistory] = useState([]);
  const [studyTopics, setStudyTopics] = useState([]);
  const [availability, setAvailability] = useState(null);
  const [clinicalTopicId, setClinicalTopicId] = useState(() => new URLSearchParams(window.location.search).get('topicId') || '');
  const [clinicalAvailability, setClinicalAvailability] = useState(null);
  const [selectedMode, setSelectedMode] = useState('practice');
  const [questionType, setQuestionType] = useState('');
  const [focus, setFocus] = useState(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('clientNeed') || params.get('topic') || '';
  });
  const [questionCount, setQuestionCount] = useState('10');
  const [error, setError] = useState('');
  const [logoutError, setLogoutError] = useState('');
  const [starting, setStarting] = useState('');
  const [startError, setStartError] = useState(null);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const historyHeading = useRef(null);

  useEffect(() => {
    const section = window.location.hash.slice(1);
    if (section) document.getElementById(section)?.scrollIntoView({ behavior: 'instant' });
  }, []);

  useEffect(() => {
    if (showingFlashcards || showingStudyGuides) return;
    let active = true;
    Promise.all([getStudentPerformance(), getStudentHistory(), getStudyTopics(), getQuestionAvailability()])
      .then(([performanceData, historyData, categoryData, availabilityData]) => {
        if (!active) return;
        setPerformance(performanceData.performance);
        setHistory(historyData.sessions || []);
        setStudyTopics(categoryData.categories || []);
        setAvailability(availabilityData);
      })
      .catch((failure) => {
        if (!active) return;
        if ([401, 403].includes(failure.status)) redirectToStudentSignIn();
        else setError(failure.message);
      });
    return () => { active = false; };
  }, [showingFlashcards, showingStudyGuides]);

  useOffcanvas({
    open: sidebarOpen, setOpen: setSidebarOpen, panelId: 'student-sidebar',
    triggerId: 'student-menu-toggle', breakpoint: '(max-width: 900px)',
  });

  async function startSession(source, options) {
    if (starting || !options.questionCount) return;
    setStartError(null);
    setStarting(source);
    try {
      const data = await startExamSession(options);
      window.location.assign(`/study-session?id=${data.session.id}`);
    } catch (requestError) {
      setStartError({ source, message: requestError.message });
      setStarting('');
    }
  }

  function confirmSessionDeletion(session, trigger) {
    requestConfirmation(trigger, {
      title: `Delete ${session.isCompleted ? 'completed' : 'in-progress'} session?`,
      description: 'This will permanently delete the session and all of its answers.',
      confirmLabel: 'Delete session',
      pendingLabel: 'Deleting…',
      destructive: true,
      onConfirm: () => removeSession(session.id),
      focusAfter: () => historyHeading.current,
    });
  }

  async function removeSession(sessionId) {
    setError('');
    await deleteExamSession(sessionId);
    setHistory((sessions) => sessions.filter((session) => session.id !== sessionId));
    try {
      const performanceData = await getStudentPerformance();
      setPerformance(performanceData.performance);
    } catch {
      setError('Session deleted. Refresh the page to update your performance summary.');
    }
  }

  async function signOut() {
    setLogoutError('');
    try {
      await logoutStudent();
      window.location.replace(studentSignInUrl());
    } catch (failure) {
      setLogoutError(failure.message);
    }
  }

  const initials = (student?.name || 'Student')
    .split(' ')
    .map((part) => part[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();
  const clientNeedTopics = studyTopics.filter((category) => category.client_need);
  const clinicalTopics = studyTopics.filter((category) => !category.client_need);
  const clinicalTopic = clinicalTopics.find((category) => String(category.id) === clinicalTopicId);
  const unavailableTopic = Boolean(clinicalTopicId && availability && !clinicalTopic);

  useEffect(() => {
    if (!clinicalTopic || showingFlashcards || showingStudyGuides) return;
    const id = clinicalTopic.id;
    let active = true;
    getQuestionAvailability(id)
      .then((data) => { if (active) setClinicalAvailability({ id, data }); })
      .catch((failure) => { if (active) setClinicalAvailability({ id, error: failure.message }); });
    return () => { active = false; };
  }, [clinicalTopic, showingFlashcards, showingStudyGuides]);

  const topicAvailability = clinicalTopic && clinicalAvailability?.id === clinicalTopic.id ? clinicalAvailability : null;
  const sessionAvailability = clinicalTopicId ? topicAvailability?.data : availability;
  const clientNeedOptions = clientNeeds.filter(([value]) =>
    !clinicalTopicId || sessionAvailability?.topics?.[value]?.total > 0,
  );
  const selectedClientNeed = clientNeeds.find(([value, label]) => value === focus || label === focus)?.[0]
    || clientNeedTopics.find((category) => category.name === focus)?.client_need;
  const missingClientNeed = clinicalTopicId && selectedClientNeed && !clientNeedOptions.some(([value]) => value === selectedClientNeed);
  const selectedAvailability = selectedClientNeed
    ? questionType
      ? sessionAvailability?.filters?.[selectedClientNeed]?.[questionType]
      : sessionAvailability?.topics?.[selectedClientNeed]
    : questionType
      ? sessionAvailability?.questionTypes?.[questionType]
      : sessionAvailability?.mixed;
  const availableCount = selectedAvailability?.available || 0;
  const countOptions = [...new Set([5, 10, 25, 50, 85, Math.min(availableCount, 85)])]
    .filter((count) => count > 0 && count <= availableCount)
    .sort((a, b) => a - b);
  const effectiveQuestionCount = countOptions.includes(Number(questionCount))
    ? questionCount
    : String(countOptions[0] || '');
  const activeSession = history.find((session) => !session.isCompleted);
  const quickPracticeCount = Math.min(10, availability?.mixed?.available || 0);
  const practiceSummary = quickPracticeCount
    ? `${quickPracticeCount} mixed-topic ${quickPracticeCount === 1 ? 'question' : 'questions'} with instant feedback.`
    : 'No practice questions are available right now.';
  const weakestCategory = [...(performance.categories || [])].sort(
    (a, b) => a.accuracy - b.accuracy,
  )[0];
  const availabilityMessage = unavailableTopic ? 'This clinical topic is unavailable. Select another topic to continue.' : topicAvailability?.error;

  return (
    <div className="student-area">
      <aside
        className={`student-sidebar ${sidebarOpen ? 'is-open' : ''}`}
        id="student-sidebar"
      >
        <div>
          <button
            className="offcanvas-close"
            data-drawer-close
            onClick={() => setSidebarOpen(false)}
            type="button"
            aria-label="Close student menu"
          >
            <ActionIcon name="close" />
          </button>
          <a className="student-brand" href="/student-area">
            <LogoMark />
            <span>
              <strong>CBRUCENCLEX</strong>
              <small>Student Area</small>
            </span>
          </a>
          <nav aria-label="Student navigation">
            <a
              className={!showingStudyGuides && !showingFlashcards ? 'active' : ''}
              href="/student-area#study"
              onClick={() => setSidebarOpen(false)}
            >
              <StudentNavIcon name="study" />
              Study
            </a>
            <a
              href="/student-area#performance"
              onClick={() => setSidebarOpen(false)}
            >
              <StudentNavIcon name="performance" />
              Performance
            </a>
            <a
              href="/student-area#history"
              onClick={() => setSidebarOpen(false)}
            >
              <StudentNavIcon name="history" />
              History
            </a>
            <a
              href="/student-area#videos"
              onClick={() => setSidebarOpen(false)}
            >
              <StudentNavIcon name="videos" />
              Videos
            </a>
            <a
              className={showingStudyGuides ? 'active' : ''}
              href="/student-area?view=study-guides"
              onClick={() => setSidebarOpen(false)}
            >
              <StudentNavIcon name="guides" />
              Study Guides
            </a>
            <a
              aria-current={showingFlashcards ? 'page' : undefined}
              className={showingFlashcards ? 'active' : ''}
              href="/student-area?view=flashcards"
              onClick={() => setSidebarOpen(false)}
            >
              <StudentNavIcon name="flashcards" />
              Flashcards
            </a>
          </nav>
        </div>
        <button className="signout-button" onClick={signOut} type="button">
          Sign out
        </button>
      </aside>
      <button
        aria-label="Close student menu"
        className={`offcanvas-backdrop ${sidebarOpen ? 'is-visible' : ''}`}
        onClick={() => setSidebarOpen(false)}
        tabIndex={-1}
        type="button"
      />
      <main className="student-content">
        <div className="student-mobile-header">
          <button
            aria-controls="student-sidebar"
            aria-expanded={sidebarOpen}
            aria-label="Open student menu"
            className="offcanvas-toggle"
            id="student-menu-toggle"
            onClick={() => setSidebarOpen(true)}
            type="button"
          >
            <span className="offcanvas-menu-icon" aria-hidden="true">
              <i />
              <i />
              <i />
            </span>
          </button>
          <strong>Student Area</strong>
        </div>
        <div className="student-topbar">
          <div className="student-welcome-copy">
            <h1>{showingFlashcards ? 'Flashcards' : showingStudyGuides ? 'Study guides' : student?.name ? `Welcome back, ${student.name.split(' ')[0]}` : 'Student dashboard'}</h1>
            {showingFlashcards && <p>Recall the answer, then reveal it to check yourself.</p>}
            {!showingStudyGuides && !showingFlashcards && (
              <>
                {activeSession ? (
                  <p>{activeSession.mode === 'PRACTICE' ? 'Practice' : 'Test'} · {sessionFocus(activeSession)} · {activeSession.questionCount} {activeSession.questionCount === 1 ? 'question' : 'questions'}</p>
                ) : availability ? <p>{practiceSummary}</p> : !error && <p role="status">Checking question availability…</p>}
                <div className="student-next-controls">
                  {activeSession ? (
                    <a className="primary-button" href={`/study-session?id=${activeSession.id}`}>Resume session</a>
                  ) : (
                    <button
                      aria-busy={starting === 'quick'}
                      className="primary-button"
                      disabled={Boolean(starting) || !quickPracticeCount}
                      onClick={() => startSession('quick', {
                        mode: 'PRACTICE', clientNeed: null, questionType: null, questionCount: quickPracticeCount,
                      })}
                      type="button"
                    >
                      <ButtonLoader loading={starting === 'quick'} loadingText="Starting...">Start practice</ButtonLoader>
                    </button>
                  )}
                  <a className="student-customize-link" href="#study">Customize session</a>
                </div>
                {startError?.source === 'quick' && <p className="student-error" role="alert">{startError.message}</p>}
              </>
            )}
          </div>
          <div className="student-hero-summary">
            <div className="student-account-summary">
              <span className={`student-plan-badge ${student?.accessTier === 'PREMIUM' ? 'premium' : 'free'}`}>
                {student?.accessTier === 'PREMIUM' && <ActionIcon name="diamond" size={13} />}
                {student?.accessTier === 'PREMIUM' ? 'Premium' : 'Free'}
              </span>
              <div aria-hidden="true" className="student-avatar">{initials}</div>
            </div>
          </div>
        </div>
        {logoutError && <p className="student-error" role="alert">{logoutError}</p>}
        {error && !availability && <p className="student-error" role="alert">{error}</p>}
        {showingFlashcards ? (
          <FlashcardStudyPanel />
        ) : showingStudyGuides ? (
          <StudyGuideContent embedded />
        ) : (
          <div className="student-dashboard-flow">
            <section className="study-builder" id="study">
              <div className="study-builder-heading">
                <h2>Start a study session</h2>
              </div>
              <div aria-label="Study mode" className="study-mode-grid" role="group">
                <button
                  aria-pressed={selectedMode === 'practice'}
                  className={selectedMode === 'practice' ? 'selected' : ''}
                  onClick={() => setSelectedMode('practice')}
                  type="button"
                >
                  <strong>Practice Mode</strong>
                  <p>
                    Get feedback and a rationale after each answer.
                  </p>
                </button>
                <button
                  aria-pressed={selectedMode === 'test'}
                  className={selectedMode === 'test' ? 'selected' : ''}
                  onClick={() => setSelectedMode('test')}
                  type="button"
                >
                  <strong>Test Mode</strong>
                  <p>
                    Review your score and rationales after submission.
                  </p>
                </button>
              </div>
              {startError?.source === 'custom' && <p className="student-error" role="alert">{startError.message}</p>}
              {availabilityMessage && <p className="student-error" role="alert">{availabilityMessage}</p>}
              <div className="session-options">
                {(clinicalTopics.length > 0 || clinicalTopicId) && (
                  <label>
                    Clinical topic
                    <select
                      value={clinicalTopicId}
                      onChange={(event) => {
                        setClinicalAvailability(null);
                        setClinicalTopicId(event.target.value);
                        setFocus('');
                      }}
                    >
                      <option value="">All clinical topics</option>
                      {clinicalTopics.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
                      {clinicalTopicId && !clinicalTopic && <option value={clinicalTopicId}>{availability ? 'Unavailable topic' : 'Loading topic…'}</option>}
                    </select>
                  </label>
                )}
                <label>
                  Client need
                  <select
                    disabled={Boolean(clinicalTopicId && !sessionAvailability)}
                    value={selectedClientNeed || ''}
                    onChange={(event) => setFocus(event.target.value)}
                  >
                    <option value="">All Client Needs</option>
                    {missingClientNeed && <option value={selectedClientNeed} disabled>{displayTopic(selectedClientNeed)}</option>}
                    {clientNeedOptions.map(([value, label]) => (
                      <option key={value} value={value}>{label}</option>
                    ))}
                  </select>
                </label>
                <label>
                  Question type
                  <select
                    value={questionType}
                    onChange={(event) => setQuestionType(event.target.value)}
                  >
                    <option value="">All question types</option>
                    {questionTypes.map(([value, label]) => (
                      <option key={value || 'all'} value={value}>{label}</option>
                    ))}
                  </select>
                </label>
                <label>
                  Number of questions
                  <select
                    disabled={!countOptions.length}
                    value={effectiveQuestionCount}
                    onChange={(event) => setQuestionCount(event.target.value)}
                  >
                    {countOptions.length ? (
                      countOptions.map((count) => (
                        <option key={count}>{count}</option>
                      ))
                    ) : (
                      <option value="">{sessionAvailability || availabilityMessage ? 'No questions available' : 'Checking availability…'}</option>
                    )}
                  </select>
                </label>
                <button
                  aria-busy={starting === 'custom'}
                  disabled={Boolean(starting) || !availableCount}
                  onClick={() => startSession('custom', {
                    mode: selectedMode.toUpperCase(),
                    clientNeed: selectedClientNeed || null,
                    ...(clinicalTopic ? { topicId: clinicalTopic.id } : {}),
                    questionType: questionType || null,
                    questionCount: Number(effectiveQuestionCount),
                  })}
                  type="button"
                >
                  <ButtonLoader loading={starting === 'custom'} loadingText="Starting...">
                    {`Start ${selectedMode === 'practice' ? 'Practice' : 'Test'}`}
                  </ButtonLoader>
                </button>

                <small className="availability-copy">
                  {sessionAvailability ? (
                    <>
                      {availableCount} available
                      {selectedAvailability?.locked ? (
                        <>
                          {' '}
                          ·{' '}
                          <span className="premium-inline">
                            <ActionIcon name="diamond" size={11} />{' '}
                            {selectedAvailability.locked} premium
                          </span>
                        </>
                      ) : null}
                    </>
                  ) : (
                    !availabilityMessage && 'Checking availability...'
                  )}
                </small>
              </div>
            </section>
            <section aria-label="Performance summary" className="student-stats" id="performance">
              <article><span>Questions answered</span><strong>{performance.questionsAnswered}</strong></article>
              <article><span>Overall accuracy</span><strong>{performance.questionsAnswered ? `${performance.accuracy}%` : '—'}</strong></article>
              <article><span>Completed sessions</span><strong>{performance.completedSessions}</strong></article>
            </section>
            <section className="student-bottom-grid" id="history">
              <article>
                <h3 ref={historyHeading} tabIndex={-1}>Recent activity</h3>
                {error && availability && <p className="student-error" role="alert">{error}</p>}
                {history.length ? (
                  <div className="session-history">
                    {history.slice(0, 5).map((session) => (
                      <div className="session-history-row" key={session.id}>
                        <a href={`/study-session?id=${session.id}`}>
                        <span>
                          <strong>
                            {session.mode === 'PRACTICE' ? 'Practice' : 'Test'}{' '}
                            · {sessionFocus(session)}
                          </strong>
                          <small>
                            {formatDate(
                              session.completedAt || session.createdAt,
                            )}
                          </small>
                        </span>
                        <b>
                          {session.isCompleted && session.maxScore
                            ? `${Math.round((session.score / session.maxScore) * 100)}%`
                            : 'Resume'}
                        </b>
                        </a>
                        <button
                          aria-haspopup="dialog"
                          aria-label={`Delete ${session.mode === 'PRACTICE' ? 'practice' : 'test'} session from ${formatDate(session.completedAt || session.createdAt)}`}
                          className="session-delete-button"
                          onClick={(event) => confirmSessionDeletion(session, event.currentTarget)}
                          title="Delete activity"
                          type="button"
                        >
                          <ActionIcon name="delete" size={17} />
                        </button>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="empty-activity">No study sessions yet</div>
                )}
              </article>
              <article>
                <h3>Recommended focus</h3>
                {weakestCategory ? (
                  <p className="performance-recommendation">
                    <strong>Based on your sessions:</strong> Review{' '}
                    {displayTopic(weakestCategory.clientNeed)} (
                    {weakestCategory.accuracy}% accuracy).
                  </p>
                ) : <p>Complete a study session to get a recommendation based on your answers.</p>}
                <a href="/student-area?view=study-guides">
                  Browse study guides
                </a>
              </article>
            </section>
            <section className="student-video-library" id="videos">
              <div className="video-library-heading">
                <div>
                  <h2>Video library</h2>
                  <p>Class recordings and video lessons are planned for Premium students.</p>
                </div>
                <span className="video-coming-soon">Coming soon</span>
              </div>
            </section>
          </div>
        )}
      </main>
    </div>
  );
}
