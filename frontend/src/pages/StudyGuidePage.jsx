import { useEffect, useState } from 'react';
import PageHero from '../components/PageHero';
import PublicLayout from '../components/PublicLayout';
import ActionIcon from '../components/ActionIcon';
import { clientNeeds } from '../data/studyQuestions';
import { getStudyGuide } from '../services/api';
import { studentUrl } from '../utils/portals';

const quickStart = [
  [
    '01',
    'Assess Your Knowledge',
    'Identify strong topics and the areas that need focused review.',
  ],
  [
    '02',
    'Create a Study Plan',
    'Build a realistic schedule around your exam date and daily routine.',
  ],
  [
    '03',
    'Practice Regularly',
    'Answer questions every day and review the rationale for every choice.',
  ],
];

const strategies = [
  [
    'Time Management',
    'Use focused blocks, schedule breaks, and protect time for review.',
  ],
  [
    'Practice Questions',
    'Practice under timed conditions and study every rationale.',
  ],
  [
    'Active Learning',
    'Teach concepts aloud, create summaries, and use spaced repetition.',
  ],
  [
    'Test Anxiety',
    'Use breathing exercises, sleep consistently, and simulate exam day.',
  ],
];

const topicImages = {
  MANAGEMENT_OF_CARE: '/images/topic-management.png',
  SAFETY_AND_INFECTION_CONTROL: '/images/topic-safety.png',
  HEALTH_PROMOTION_AND_MAINTENANCE: '/images/topic-health-promotion.png',
  PSYCHOSOCIAL_INTEGRITY: '/images/topic-psychosocial.png',
  BASIC_CARE_AND_COMFORT: '/images/topic-basic-care.png',
  PHARMACOLOGICAL_AND_PARENTERAL_THERAPIES: '/images/topic-pharmacology.png',
  REDUCTION_OF_RISK_POTENTIAL: '/images/topic-risk-reduction.png',
  PHYSIOLOGICAL_ADAPTATION: '/images/topic-physiological.png',
};

function StudyTopicCard({ topic, embedded }) {
  const params = topic.client_need ? { clientNeed: topic.client_need } : { topicId: topic.id };
  const practiceUrl = (clientNeed) => studentUrl(
    `/student-area?${new URLSearchParams({ ...params, ...(clientNeed ? { clientNeed } : {}) })}#study`,
  );
  const needs = clientNeeds.filter(([value]) => topic.client_needs?.includes(value));
  const practiceLabel = topic.client_need ? 'Practice questions' : 'Practice all questions';

  return (
    <article className="topic-image-card">
      <div className="topic-card-visual" style={{ backgroundImage: `url('${topicImages[topic.client_need] || '/images/study-topics.png'}')` }}>
        <div className="topic-card-overlay">
          <div className="topic-card-meta">
            {embedded ? (
              <span className="topic-question-count total-count">
                {topic.question_count} {topic.question_count === 1 ? 'question' : 'questions'}
              </span>
            ) : (
              <>
                <span className="topic-question-count free-count">{topic.free_question_count} free</span>
                {topic.premium_question_count > 0 && (
                  <a className="topic-question-count premium-count" href="/pricing">
                    <ActionIcon name="diamond" size={11} /> {topic.premium_question_count} premium
                  </a>
                )}
              </>
            )}
          </div>
          <h3>{topic.name}</h3>
          {topic.description && <p>{topic.description}</p>}
        </div>
      </div>
      <div className="topic-practice">
        {topic.question_count > 0 ? (
          <a href={practiceUrl()} aria-label={`${practiceLabel} for ${topic.name}`}>{practiceLabel}</a>
        ) : (
          <p>No practice questions yet.</p>
        )}
        {!topic.client_need && needs.length > 0 && (
          <details>
            <summary>Practice by Client Need</summary>
            <ul>
              {needs.map(([value, label]) => <li key={value}><a href={practiceUrl(value)}>{label}</a></li>)}
            </ul>
          </details>
        )}
      </div>
      {topic.modules?.length > 0 && (
        <div className="topic-card-content">
          <div className="study-module-preview">
            {topic.modules.map((module) => (
              <details key={module.id}>
                <summary>
                  <span>{module.title}</span>
                  <small>{module.estimated_minutes ? `${module.estimated_minutes} min` : 'Lesson'}</small>
                </summary>
                <p>{module.summary}</p>
                {module.content && <div className="module-copy">{module.content}</div>}
              </details>
            ))}
          </div>
        </div>
      )}
    </article>
  );
}

export function StudyGuideContent({ embedded = false }) {
  const [search, setSearch] = useState(() => new URLSearchParams(window.location.search).get('search') || '');
  const [view, setView] = useState('');
  const [topics, setTopics] = useState(null);
  const [loadError, setLoadError] = useState(false);

  useEffect(() => {
    getStudyGuide()
      .then((data) => setTopics(data.topics || []))
      .catch(() => setLoadError(true));
  }, []);

  const term = search.trim().toLowerCase();
  const activeView = view || (term || !topics?.some((topic) => !topic.client_need) ? 'all' : 'clinical');
  const filteredTopics = (topics || []).filter((topic) => {
    const matchesView = activeView === 'all' || (activeView === 'clinical' ? !topic.client_need : topic.client_need);
    return matchesView && `${topic.name} ${topic.description || ''}`.toLowerCase().includes(term);
  });

  return (
    <>
      {embedded ? (
        <div className="embedded-guide-heading">
          <div>
            <span className="category-label">Study guides</span>
            <h1>Study by topic</h1>
            <p>Review lessons without leaving your student dashboard.</p>
          </div>
          <a href="/student-area">Back to dashboard</a>
        </div>
      ) : (
        <PageHero
        align="center"
        className="study-guide-hero"
        image="/images/study-guide-banner.png"
        imageAlt="Nursing student reviewing NCLEX study materials"
        title="NCLEX Study Guide"
          text="A clear path from your first review session to exam day."
        />
      )}
      <section className={embedded ? 'embedded-guide-content study-guide-topics' : 'page-section study-guide-topics'}>
        <div className="centered-heading">
          <h2>Study by Topic</h2>
        </div>
        <div className="study-topic-toolbar">
          <label className="study-search">
            <span>Search</span>
            <input
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search subjects..."
              type="search"
              value={search}
            />
          </label>
          <label className="study-filter">
            <span>Show</span>
            <select
              onChange={(event) => setView(event.target.value)}
              value={activeView}
            >
              <option value="clinical">Clinical topics</option>
              <option value="client-needs">Client Needs</option>
              <option value="all">All study guides</option>
            </select>
          </label>
        </div>
        {loadError ? (
          <p className="empty-state" role="alert">Study topics could not be loaded. Reload the page to try again.</p>
        ) : !topics ? (
          <p className="empty-state" role="status">Loading study topics…</p>
        ) : filteredTopics.length ? (
          <div className="topic-grid">
            {filteredTopics.map((topic) => <StudyTopicCard key={topic.id} topic={topic} embedded={embedded} />)}
          </div>
        ) : (
          <p className="empty-state" role="status">
            {search ? 'No study guides match your search.' : 'No study guides are available for this selection.'}
          </p>
        )}
        <div className="quick-start">
          <h2>Quick Start Guide</h2>
          <div className="three-column">
            {quickStart.map(([number, title, text]) => (
              <article key={number}>
                <span>{number}</span>
                <h3>{title}</h3>
                <p>{text}</p>
              </article>
            ))}
          </div>
        </div>
      </section>
      <section
        className={
          embedded ? 'embedded-guide-strategies' : 'page-section muted-section'
        }
      >
        <div className="centered-heading">
          <span>Build a routine</span>
          <h2>Effective Study Strategies</h2>
        </div>
        <div className="strategy-grid">
          {strategies.map(([title, text]) => (
            <article key={title}>
              <h3>{title}</h3>
              <p>{text}</p>
            </article>
          ))}
        </div>
      </section>
    </>
  );
}

export default function StudyGuidePage() {
  return (
    <PublicLayout>
      <StudyGuideContent />
    </PublicLayout>
  );
}
