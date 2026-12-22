import { useEffect, useState } from 'react';
import ButtonLoader from './ButtonLoader';
import DragDropAnswer from './DragDropAnswer';
import { answerText, clientNeeds as clientNeedOptions, numericQuestionType, questionTypes as questionTypeOptions } from '../data/studyQuestions';
import MatrixAnswer from './MatrixAnswer';
import NumericAnswer from './NumericAnswer';
import QuestionContent from './QuestionContent';
import RichTextContent from './RichTextContent';
import { studentSignInUrl } from '../utils/portals';
import {
  getGuestQuestionAvailability,
  startGuestQuestionPreview,
  submitGuestQuestionAnswer,
} from '../services/api';

const clientNeedLabels = Object.fromEntries(clientNeedOptions);
const questionTypeLabels = { ...Object.fromEntries(questionTypeOptions), CASE_STUDY: 'NGN case study' };

const multipleTypes = ['MULTIPLE_RESPONSE', 'EXTENDED_MULTIPLE_RESPONSE', 'HOT_SPOT'];
const groupedTypes = ['CLOZE_DROP_DOWN'];
const defaultQuestionCount = 5;

export default function GuestQuestionPreview() {
  const [combinations, setCombinations] = useState([]);
  const [filters, setFilters] = useState({ clientNeed: '', questionType: '' });
  const [questionCountInput, setQuestionCountInput] = useState(null);
  const [questions, setQuestions] = useState([]);
  const [index, setIndex] = useState(0);
  const [selected, setSelected] = useState([]);
  const [feedback, setFeedback] = useState(null);
  const [results, setResults] = useState([]);
  const [phase, setPhase] = useState('setup');
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    getGuestQuestionAvailability()
      .then((data) => setCombinations(data.combinations || []))
      .catch((requestError) => setError(requestError.message))
      .finally(() => setLoading(false));
  }, []);

  const clientNeeds = [...new Set(combinations.map((item) => item.clientNeed))];
  const matchingClientNeed = combinations.filter((item) => !filters.clientNeed || item.clientNeed === filters.clientNeed);
  const questionTypes = [...new Set(matchingClientNeed.map((item) => item.questionType))];
  const availableCount = matchingClientNeed
    .filter((item) => !filters.questionType || item.questionType === filters.questionType)
    .reduce((sum, item) => sum + item.count, 0);
  const countValue = availableCount ? questionCountInput ?? String(Math.min(defaultQuestionCount, availableCount)) : '';
  const questionCount = Number(countValue);
  const validQuestionCount = Number.isSafeInteger(questionCount) && questionCount >= 1 && questionCount <= availableCount;
  const invalidQuestionCount = availableCount > 0 && !validQuestionCount;
  const countLimit = availableCount.toLocaleString();
  const currentQuestion = questions[index];
  const numeric = currentQuestion?.questionType === numericQuestionType;
  const groupedOptions = currentQuestion?.options?.reduce((groups, option) => {
    const group = option.group || 'Response';
    return { ...groups, [group]: [...(groups[group] || []), option] };
  }, {}) || {};

  function updateClientNeed(value) {
    setError('');
    setFilters((current) => ({
      ...current,
      clientNeed: value,
      questionType: combinations.some((item) => (!value || item.clientNeed === value)
        && item.questionType === current.questionType) ? current.questionType : '',
    }));
  }

  async function startPreview(event) {
    event.preventDefault();
    if (loading || !validQuestionCount) return;
    setError('');
    setLoading(true);
    try {
      const data = await startGuestQuestionPreview({
        clientNeed: filters.clientNeed || null,
        questionType: filters.questionType || null,
        questionCount,
      });
      setQuestions(data.questions);
      setIndex(0);
      setSelected([]);
      setFeedback(null);
      setResults([]);
      setPhase('practice');
    } catch (requestError) {
      setError(requestError.message);
      if (requestError.status === 409) {
        await getGuestQuestionAvailability().then((data) => setCombinations(data.combinations || []), () => {});
      }
    } finally {
      setLoading(false);
    }
  }

  function choose(optionId) {
    if (feedback) return;
    if (multipleTypes.includes(currentQuestion.questionType)) {
      setSelected((values) => values.includes(optionId)
        ? values.filter((value) => value !== optionId)
        : [...values, optionId]);
    } else {
      setSelected([optionId]);
    }
  }

  async function checkAnswer() {
    setError('');
    setSubmitting(true);
    try {
      const data = await submitGuestQuestionAnswer({
        questionId: currentQuestion.id,
        selected,
      });
      setFeedback(data);
      setResults((current) => [...current, data]);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSubmitting(false);
    }
  }

  function continuePreview() {
    if (index === questions.length - 1) {
      setPhase('results');
      return;
    }
    setIndex((current) => current + 1);
    setSelected([]);
    setFeedback(null);
    setError('');
  }

  function restart() {
    setPhase('setup');
    setQuestions([]);
    setSelected([]);
    setFeedback(null);
    setResults([]);
    setError('');
  }

  if (phase === 'results') {
    const correct = results.filter((result) => result.isCorrect).length;
    const percentage = results.length ? Math.round((correct / results.length) * 100) : 0;
    return (
      <section className="page-section guest-preview-section" id="guest-practice">
        <div className="guest-result-card">
          <span className="category-label">Guest practice complete</span>
          <strong className="guest-result-score">{percentage}%</strong>
          <h2>You answered {correct} of {results.length} correctly.</h2>
          <p>Your free preview is not saved. Sign in for complete sessions, progress tracking, and the full premium question bank.</p>
          <div className="guest-result-actions">
            <button onClick={restart} type="button">Try another free set</button>
            <a href={studentSignInUrl()}>Student sign-in</a>
            <a className="secondary" href="/pricing">View plans</a>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="page-section guest-preview-section" id="guest-practice">
      <div className="guest-preview-heading">
        <div>
          <h2>Try the question bank</h2>
          <p>Choose how many free questions to answer and see the rationale after each one. No account required.</p>
        </div>
      </div>

      {phase === 'setup' ? (
        <form className="guest-preview-builder" onSubmit={startPreview}>
          <label>
            Client need
            <select disabled={loading} value={filters.clientNeed} onChange={(event) => updateClientNeed(event.target.value)}>
              <option value="">All client needs</option>
              {clientNeeds.map((value) => <option key={value} value={value}>{clientNeedLabels[value] || value}</option>)}
            </select>
          </label>
          <label>
            Question type
            <select disabled={loading} value={filters.questionType} onChange={(event) => {
              setError('');
              setFilters({ ...filters, questionType: event.target.value });
            }}>
              <option value="">All question types</option>
              {filters.questionType && !questionTypes.includes(filters.questionType) && (
                <option value={filters.questionType} disabled>{questionTypeLabels[filters.questionType] || filters.questionType}</option>
              )}
              {questionTypes.map((value) => <option key={value} value={value}>{questionTypeLabels[value] || value}</option>)}
            </select>
          </label>
          <label>
            Number of questions
            <input
              aria-describedby="guest-question-count-hint"
              aria-invalid={invalidQuestionCount}
              disabled={loading || !availableCount}
              inputMode="numeric"
              max={availableCount}
              min={1}
              onChange={(event) => {
                setError('');
                setQuestionCountInput(event.target.value);
              }}
              required
              step={1}
              type="number"
              value={countValue}
            />
          </label>
          <button disabled={loading || !validQuestionCount} type="submit">
            <ButtonLoader loading={loading} loadingText="Loading questions...">Start free practice</ButtonLoader>
          </button>
          <small id="guest-question-count-hint" role="status">
            {loading ? 'Checking free questions…' : `${countLimit} matching free question${availableCount === 1 ? '' : 's'}`}
            {!loading && invalidQuestionCount && <span className="guest-count-error">. Enter {availableCount === 1 ? '1' : `a whole number from 1 to ${countLimit}`}.</span>}
          </small>
          {error && <p className="student-error" role="alert">{error}</p>}
        </form>
      ) : (
        <QuestionContent as="div" className="guest-question-card">
          <div className="guest-question-progress">
            <span>Question {index + 1} of {questions.length}</span>
            <span>{questionTypeLabels[currentQuestion.questionType]}</span>
          </div>
          <div className="guest-progress-track"><span style={{ width: `${((index + 1) / questions.length) * 100}%` }} /></div>
          <span className="category-label">{clientNeedLabels[currentQuestion.clientNeed]}</span>
          {currentQuestion.stem && <p className="guest-question-stem">{currentQuestion.stem}</p>}
          {currentQuestion.content?.image?.url && (
            <figure className="question-clinical-image">
              <a href={currentQuestion.content.image.url} rel="noreferrer" target="_blank" title="Open full-size image">
                <img alt={currentQuestion.content.image.alt || ''} src={currentQuestion.content.image.url} />
              </a>
              {currentQuestion.content.image.caption && <figcaption>{currentQuestion.content.image.caption}</figcaption>}
            </figure>
          )}
          <h3>{currentQuestion.prompt}</h3>

          {groupedTypes.includes(currentQuestion.questionType) && (
            <div className="ngn-grouped-options">
              {Object.entries(groupedOptions).map(([group, options]) => (
                <label key={group}>
                  <span>{group}</span>
                  <select disabled={Boolean(feedback)} onChange={(event) => setSelected((values) => [...values.filter((id) => !options.some((option) => option.id === id)), event.target.value].filter(Boolean))} value={selected.find((id) => options.some((option) => option.id === id)) || ''}>
                    <option value="">Select...</option>
                    {options.map((option) => <option key={option.id} value={option.id}>{option.text}</option>)}
                  </select>
                </label>
              ))}
            </div>
          )}

          {currentQuestion.questionType === 'MATRIX_GRID' && (
            <MatrixAnswer disabled={Boolean(feedback)} onChange={setSelected} question={currentQuestion} selected={selected} />
          )}

          {numeric && <NumericAnswer disabled={submitting || Boolean(feedback)} onChange={setSelected} question={currentQuestion} selected={selected} />}
          {currentQuestion.questionType === 'DRAG_DROP' ? (
            <DragDropAnswer disabled={Boolean(feedback)} onChange={setSelected} options={currentQuestion.options} selected={selected} />
          ) : !numeric && ![...groupedTypes, 'MATRIX_GRID'].includes(currentQuestion.questionType) && (
            <div className="guest-answer-options">
              {currentQuestion.options.map((option) => (
                <button aria-pressed={selected.includes(option.id)} className={selected.includes(option.id) ? 'selected' : ''} disabled={Boolean(feedback)} key={option.id} onClick={() => choose(option.id)} type="button">
                  <span>{option.id.toUpperCase()}</span>{option.text}
                </button>
              ))}
            </div>
          )}

          {feedback && (
            <div className={`answer-feedback ${feedback.isCorrect ? 'correct' : 'review'}`} role="status">
              <strong>{feedback.isCorrect ? 'Correct' : 'Review this answer'}</strong>
              {numeric && <p>Correct answer: {answerText(currentQuestion, feedback.correctAnswers)}</p>}
              <RichTextContent value={feedback.rationale} />
            </div>
          )}
          {error && <p className="student-error" role="alert">{error}</p>}
          <div className="guest-question-actions">
            <button className="secondary" onClick={restart} type="button">Exit preview</button>
            {feedback ? (
              <button onClick={continuePreview} type="button">{index === questions.length - 1 ? 'See results' : 'Next question'}</button>
            ) : (
              <button disabled={!selected.length || submitting} onClick={checkAnswer} type="button">
                <ButtonLoader loading={submitting} loadingText="Checking...">Check answer</ButtonLoader>
              </button>
            )}
          </div>
        </QuestionContent>
      )}
    </section>
  );
}
