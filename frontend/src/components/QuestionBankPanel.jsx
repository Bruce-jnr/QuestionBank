import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import ButtonLoader from './ButtonLoader';
import ActionIcon from './ActionIcon';
import AdminRecordDetails from './AdminRecordDetails';
import { useConfirmation } from './confirmation';
import { clientNeeds, numericQuestionType, questionTypes } from '../data/studyQuestions';
import {
  archiveQuestion,
  createQuestion,
  getAdminCategories,
  getQuestion,
  getQuestions,
  importQuestions,
  uploadQuestionImage,
  updateQuestion,
} from '../services/api';

const RichTextEditor = lazy(() => import('./RichTextEditor'));
const questionsPerPage = 10;

const emptyQuestion = {
  externalId: '',
  stem: '',
  prompt: '',
  options: [
    { id: 'a', text: '' },
    { id: 'b', text: '' },
  ],
  correctAnswers: ['a'],
  content: {},
  rationale: '',
  clientNeed: 'MANAGEMENT_OF_CARE',
  topicId: '',
  questionType: 'MULTIPLE_CHOICE',
  scoringMethod: 'ZERO_ONE',
  difficulty: 0.5,
  status: 'DRAFT',
  accessTier: 'FREE',
};

const emptyFilters = { status: '', accessTier: '', questionType: '', clientNeed: '', topicId: '' };
const emptyNumericSettings = { unit: '', decimalPlaces: 0 };
const multipleResponseTypes = ['MULTIPLE_RESPONSE', 'EXTENDED_MULTIPLE_RESPONSE'];

function apiQuestion(question) {
  const result = {
    externalId: question.external_id || '',
    stem: question.stem,
    prompt: question.prompt,
    options: question.options,
    correctAnswers: question.correct_answers,
    content: question.content || {},
    rationale: question.rationale,
    clientNeed: question.client_need,
    topicId: question.topic_id ?? '',
    questionType: question.question_type,
    scoringMethod: question.scoring_method,
    difficulty: question.difficulty,
    status: question.status,
    accessTier: question.access_tier || 'FREE',
  };
  return result.questionType === 'MATRIX_GRID' ? ensureMatrixForm(result) : result;
}

function defaultMatrix() {
  return {
    mode: 'SINGLE_RESPONSE',
    rows: [{ id: 'row-1', label: '' }, { id: 'row-2', label: '' }],
    columns: [{ id: 'column-1', label: '' }, { id: 'column-2', label: '' }],
  };
}

function matrixOptions(matrix) {
  return matrix.rows.flatMap((row) => matrix.columns.map((column) => ({
    id: `${row.id}:${column.id}`,
    text: column.label,
    group: row.label,
    rowId: row.id,
    columnId: column.id,
  })));
}

function ensureMatrixForm(form) {
  if (form.content?.matrix?.rows?.length && form.content.matrix.columns?.length) return form;
  if (form.options?.some((option) => option.group)) {
    const rowLabels = [...new Set(form.options.map((option) => option.group).filter(Boolean))];
    const columnLabels = [...new Set(form.options.map((option) => option.text).filter(Boolean))];
    const matrix = {
      mode: 'SINGLE_RESPONSE',
      rows: rowLabels.map((label, index) => ({ id: `row-${index + 1}`, label })),
      columns: columnLabels.map((label, index) => ({ id: `column-${index + 1}`, label })),
    };
    const correctAnswers = [];
    matrix.rows.forEach((row) => matrix.columns.forEach((column) => {
      const previous = form.options.find((option) => option.group === row.label && option.text === column.label);
      if (previous && form.correctAnswers.includes(previous.id)) correctAnswers.push(`${row.id}:${column.id}`);
    }));
    return {
      ...form,
      content: { ...(form.content || {}), matrix },
      options: matrixOptions(matrix),
      correctAnswers,
    };
  }
  const matrix = defaultMatrix();
  return {
    ...form,
    content: { ...(form.content || {}), matrix },
    options: matrixOptions(matrix),
    correctAnswers: [],
  };
}

function parseCsv(text) {
  const rows = [];
  let row = [],
    field = '',
    quoted = false;
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    if (char === '"' && quoted && text[index + 1] === '"') {
      field += '"';
      index += 1;
    } else if (char === '"') quoted = !quoted;
    else if (char === ',' && !quoted) {
      row.push(field);
      field = '';
    } else if ((char === '\n' || char === '\r') && !quoted) {
      if (char === '\r' && text[index + 1] === '\n') index += 1;
      row.push(field);
      field = '';
      if (row.some((value) => value.trim())) rows.push(row);
      row = [];
    } else field += char;
  }
  row.push(field);
  if (row.some((value) => value.trim())) rows.push(row);
  if (rows.length < 2)
    throw new Error('CSV must contain a header and at least one question.');
  const headers = rows[0].map((value) => value.trim());
  return rows
    .slice(1)
    .map((values) =>
      Object.fromEntries(
        headers.map((header, i) => [header, values[i]?.trim() || '']),
      ),
    );
}

function parseOptions(value) {
  if (value.trim().startsWith('[')) return JSON.parse(value);
  return value
    .split('|')
    .filter(Boolean)
    .map((option) => {
      const divider = option.indexOf(':');
      if (divider < 1)
        throw new Error('CSV options must use id:text pairs separated by |.');
      return {
        id: option.slice(0, divider).trim(),
        text: option.slice(divider + 1).trim(),
      };
    });
}

function normalizeImport(question, isCsv) {
  const questionType = question.questionType || 'MULTIPLE_CHOICE';
  const numeric = questionType === numericQuestionType;
  const content = question.content || {};
  const precision = question.decimalPlaces;
  const numericContent = numeric && isCsv
    ? { ...content, numeric: { unit: question.unit || '', decimalPlaces: /^[012]$/.test(precision ?? '') ? Number(precision) : null } }
    : content;
  const normalized = {
    externalId: question.externalId || null,
    stem: question.stem,
    prompt: question.prompt,
    topicId: question.topicId,
    options: Array.isArray(question.options)
      ? question.options
      : parseOptions(question.options || ''),
    content: numericContent,
    correctAnswers: Array.isArray(question.correctAnswers)
      ? question.correctAnswers
      : (question.correctAnswers || '')
          .split('|')
          .map((value) => value.trim())
          .filter(Boolean),
    rationale: question.rationale,
    clientNeed: question.clientNeed,
    questionType,
    scoringMethod: question.scoringMethod || 'ZERO_ONE',
    difficulty: Number(question.difficulty || 0.5),
    status: question.status || 'DRAFT',
    accessTier: question.accessTier || 'FREE',
  };
  return normalized;
}

export default function QuestionBankPanel({ onManageTopics }) {
  const requestConfirmation = useConfirmation();
  const [questions, setQuestions] = useState([]);
  const [clinicalTopics, setClinicalTopics] = useState(null);
  const [topicLoadError, setTopicLoadError] = useState('');
  const [importTopicId, setImportTopicId] = useState('');
  const [search, setSearch] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');
  const [filters, setFilters] = useState(emptyFilters);
  const [appliedFilters, setAppliedFilters] = useState(emptyFilters);
  const [pagination, setPagination] = useState({
    page: 1,
    total: 0,
    totalPages: 1,
  });
  const [loading, setLoading] = useState(true);
  const [loadingAction, setLoadingAction] = useState('');
  const [saving, setSaving] = useState(false);
  const [importing, setImporting] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [editing, setEditing] = useState(null);
  const [loadingQuestion, setLoadingQuestion] = useState(null);
  const [form, setForm] = useState(emptyQuestion);
  const fileInput = useRef(null);
  const mounted = useRef(false);
  const listRequest = useRef(null);
  const detailRequest = useRef(null);
  const tableBusy = loading || loadingQuestion !== null || importing || saving;

  const loadQuestions = useCallback(async (
    page = 1,
    searchTerm = '',
    activeFilters = emptyFilters,
    action = '',
  ) => {
    if (!mounted.current) return;
    listRequest.current?.abort();
    const controller = new AbortController();
    listRequest.current = controller;
    const { signal } = controller;
    setLoading(true);
    setLoadingAction(action);
    setError('');
    const params = new URLSearchParams({ page: String(page), limit: String(questionsPerPage), view: 'list' });
    if (searchTerm) params.set('search', searchTerm);
    Object.entries(activeFilters).forEach(([key, value]) => {
      if (value) params.set(key, value);
    });
    try {
      let data = await getQuestions(params, signal);
      if (data.pagination.page > data.pagination.totalPages) {
        params.set('page', String(data.pagination.totalPages));
        data = await getQuestions(params, signal);
      }
      if (signal.aborted) return;
      setQuestions(data.questions);
      setPagination(data.pagination);
      setAppliedSearch(searchTerm);
      setAppliedFilters(activeFilters);
    } catch (requestError) {
      if (!signal.aborted) setError(requestError.message);
    } finally {
      if (!signal.aborted) {
        setLoading(false);
        setLoadingAction('');
      }
    }
  }, []);

  useEffect(() => {
    mounted.current = true;
    let active = true;

    async function start() {
      await Promise.resolve();
      if (!active) return;
      loadQuestions();
      try {
        const { categories } = await getAdminCategories('STUDY');
        if (active) setClinicalTopics(categories.filter((category) => !category.client_need));
      } catch {
        if (active) setTopicLoadError('Clinical topics could not be loaded. Reload the Question Bank to try again.');
      }
    }

    start();
    return () => {
      mounted.current = false;
      active = false;
      listRequest.current?.abort();
      detailRequest.current?.abort();
    };
  }, [loadQuestions]);

  function submitSearch(event) {
    event.preventDefault();
    if (!tableBusy) loadQuestions(1, search.trim(), filters, 'search');
  }

  function clearFilters() {
    setSearch('');
    setFilters(emptyFilters);
    loadQuestions(1, '', emptyFilters, 'search');
  }

  async function openEditor(questionId = null) {
    setError('');
    setNotice('');
    if (!questionId) {
      setEditing(null);
      setForm({
        ...emptyQuestion,
        options: emptyQuestion.options.map((option) => ({ ...option })),
      });
      return;
    }

    const controller = new AbortController();
    detailRequest.current = controller;
    const { signal } = controller;
    setLoadingQuestion(questionId);
    try {
      const { question } = await getQuestion(questionId, signal);
      if (signal.aborted) return;
      setEditing(question);
      setForm(apiQuestion(question));
    } catch (requestError) {
      if (!signal.aborted) setError(requestError.message);
    } finally {
      if (!signal.aborted) setLoadingQuestion(null);
    }
  }

  async function saveQuestion(event) {
    event.preventDefault();
    setNotice('');
    if (!form.rationale.trim()) {
      setError('Enter the answer rationale.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      let correctAnswers = form.correctAnswers;
      if (multipleResponseTypes.includes(form.questionType)) {
        const optionIds = new Set(form.options.map((option) => option.id));
        if (optionIds.size !== form.options.length) throw new Error('Give each option a unique ID.');
        correctAnswers = [...optionIds].filter((id) => form.correctAnswers.includes(id));
        if (!correctAnswers.length) throw new Error('Mark at least one answer option as correct.');
      }
      if (form.questionType === 'MATRIX_GRID') {
        const unansweredRow = form.content.matrix.rows.find((row) =>
          !form.correctAnswers.some((answer) => answer.startsWith(`${row.id}:`)));
        if (unansweredRow) throw new Error(`Select at least one correct response for ${unansweredRow.label || 'every matrix row'}.`);
      }
      const payload = {
        ...form,
        correctAnswers,
        topicId: form.topicId ? Number(form.topicId) : null,
        externalId: form.externalId || null,
        difficulty: Number(form.difficulty),
      };
      if (editing) await updateQuestion(editing.id, payload);
      else await createQuestion(payload);
      setNotice(editing ? 'Question updated.' : 'Question created.');
      setEditing(null);
      setForm(emptyQuestion);
      await loadQuestions(pagination.page, appliedSearch, appliedFilters);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSaving(false);
    }
  }

  async function importFile(event) {
    const file = event.target.files?.[0];
    if (!file) return;
    setError('');
    setNotice('');
    setImporting(true);
    try {
      const text = await file.text();
      const isCsv = !file.name.toLowerCase().endsWith('.json');
      const raw = isCsv ? parseCsv(text) : JSON.parse(text);
      const importedRows = Array.isArray(raw) ? raw : raw.questions;
      if (!Array.isArray(importedRows) || !importedRows.length)
        throw new Error('The file does not contain any questions.');
      const questionsToImport = importedRows.map((question) => ({
        ...normalizeImport(question, isCsv),
        ...(importTopicId ? { topicId: Number(importTopicId) } : {}),
      }));
      const result = await importQuestions(questionsToImport);
      const importedMessage = `${result.imported} question${result.imported === 1 ? '' : 's'} imported`;
      const skippedMessage = result.skipped
        ? `; ${result.skipped} duplicate${result.skipped === 1 ? '' : 's'} skipped`
        : '';
      setNotice(`${importedMessage}${skippedMessage}.`);
      setSearch('');
      const nextFilters = { ...emptyFilters, topicId: importTopicId };
      setFilters(nextFilters);
      await loadQuestions(1, '', nextFilters);
    } catch (importError) {
      setError(importError.message || 'Unable to import questions.');
    } finally {
      setImporting(false);
      event.target.value = '';
    }
  }

  function confirmArchive(question, trigger) {
    requestConfirmation(trigger, {
      title: 'Archive this question?',
      description: 'Archived questions are excluded from new practice and test sessions.',
      confirmLabel: 'Archive question',
      pendingLabel: 'Archiving…',
      destructive: true,
      onConfirm: async () => {
        await archiveQuestion(question.id);
        await loadQuestions(pagination.page, appliedSearch, appliedFilters);
      },
    });
  }

  function downloadTemplate() {
    const header =
      'externalId,stem,prompt,options,correctAnswers,rationale,clientNeed,questionType,scoringMethod,difficulty,status,accessTier,unit,decimalPlaces\n';
    const example =
      'sample-001,"A nurse is caring for a client.","What should the nurse do first?","a:Assess the client|b:Call the provider",a,"Assessment comes before intervention.",MANAGEMENT_OF_CARE,MULTIPLE_CHOICE,ZERO_ONE,0.5,DRAFT,FREE,,\n';
    const numericExample =
      'sample-002,"A practice syringe holds 5 mL and is half full.","How much liquid is in the syringe?",,2.50,"Half of 5 mL is 2.50 mL.",PHARMACOLOGICAL_AND_PARENTERAL_THERAPIES,NUMERIC_FILL_IN,ZERO_ONE,0.5,DRAFT,FREE,mL,2\n';
    const link = document.createElement('a');
    link.href = URL.createObjectURL(
      new Blob([header + example + numericExample], { type: 'text/csv' }),
    );
    link.download = 'question-import-template.csv';
    link.click();
    URL.revokeObjectURL(link.href);
  }

  return (
    <>
      <div className="dashboard-heading question-heading">
        <div>
          <h1>Question Bank</h1>
          <p>Create, publish, edit, or import NCLEX questions.</p>
        </div>
        <div className="question-heading-actions">
          <button
            className="secondary-button"
            onClick={downloadTemplate}
            type="button"
          >
            CSV Template
          </button>
          <button disabled={tableBusy} onClick={() => openEditor()} type="button">
            Add Question
          </button>
        </div>
      </div>
      {error && editing === null && form === emptyQuestion && <p className="error-text" role="alert">{error}</p>}
      {topicLoadError && <p className="error-text" role="alert">{topicLoadError}</p>}
      {notice && <p className="success-text" role="status">{notice}</p>}
      <div className="question-import-controls">
        <label>
          Import questions into
          <select disabled={importing || !clinicalTopics} value={importTopicId} onChange={(event) => setImportTopicId(event.target.value)}>
            <option value="">No clinical topic</option>
            {clinicalTopics?.map((topic) => <option key={topic.id} value={topic.id}>{topic.name}</option>)}
          </select>
        </label>
        <input accept=".json,.csv,application/json,text/csv" hidden onChange={importFile} ref={fileInput} type="file" />
        <button aria-busy={importing} className="secondary-button" disabled={tableBusy} onClick={() => fileInput.current?.click()} type="button">
          <ButtonLoader loading={importing} loadingText="Importing...">Upload JSON or CSV</ButtonLoader>
        </button>
      </div>
      <p className="question-import-note">
        The selected topic applies to the whole upload. Each row still needs a Client Need. Duplicate questions are skipped.
      </p>
      <section className="dashboard-panel">
        <form className="question-filter-bar" onSubmit={submitSearch}>
          <label className="question-filter-search">
            <span>Search questions</span>
            <input onChange={(event) => setSearch(event.target.value)} placeholder="ID, stem, or prompt..." value={search} />
          </label>
          <label>
            <span>Clinical topic</span>
            <select value={filters.topicId} onChange={(event) => setFilters({ ...filters, topicId: event.target.value })}>
              <option value="">All clinical topics</option>
              <option value="unassigned">No clinical topic assigned</option>
              {clinicalTopics?.map((topic) => <option key={topic.id} value={topic.id}>{topic.name}</option>)}
            </select>
          </label>
          <label><span>Client need</span><select value={filters.clientNeed} onChange={(event) => setFilters({ ...filters, clientNeed: event.target.value })}><option value="">All client needs</option>{clientNeeds.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
          <label><span>Status</span><select value={filters.status} onChange={(event) => setFilters({ ...filters, status: event.target.value })}><option value="">All statuses</option><option value="DRAFT">Draft</option><option value="PUBLISHED">Published</option><option value="ARCHIVED">Archived</option></select></label>
          <label><span>Access</span><select value={filters.accessTier} onChange={(event) => setFilters({ ...filters, accessTier: event.target.value })}><option value="">All access</option><option value="FREE">Free</option><option value="PREMIUM">Premium</option></select></label>
          <label><span>Question type</span><select value={filters.questionType} onChange={(event) => setFilters({ ...filters, questionType: event.target.value })}><option value="">All types</option>{questionTypes.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
          {clinicalTopics?.length === 0 && (
            <p className="question-filter-help">
              Create clinical topics in <button className="text-button" onClick={onManageTopics} type="button">Study Topics</button>, then assign them to questions.
            </p>
          )}
          <div className="question-filter-actions">
            <button aria-busy={loadingAction === 'search'} disabled={tableBusy} type="submit"><ButtonLoader loading={loadingAction === 'search'} loadingText="Filtering...">Apply filters</ButtonLoader></button>
            <button className="secondary-button" disabled={tableBusy} onClick={clearFilters} type="button">Clear</button>
          </div>
        </form>
        <div className="dashboard-table-wrap">
          <table className="dashboard-table question-table admin-record-table">
            <thead>
              <tr>
                <th scope="col">Question</th>
                <th className="record-desktop" scope="col">Client Need</th>
                <th className="record-desktop" scope="col">Type</th>
                <th className="record-desktop" scope="col">Status</th>
                <th className="record-desktop" scope="col">Access</th>
                <th scope="col">Actions</th>
              </tr>
            </thead>
            <tbody>
              {questions.map((question) => {
                const category = clientNeeds.find(([value]) => value === question.client_need)?.[1] || question.client_need;
                const type = question.question_type.replaceAll('_', ' ');
                const premium = question.access_tier === 'PREMIUM';
                const status = <span className={`status ${question.status.toLowerCase()}`}>{question.status}</span>;
                const access = (
                  <span className={`access-tier ${premium ? 'premium' : 'free'}`}>
                    {premium && <ActionIcon name="diamond" size={12} />}
                    {premium ? 'Premium' : 'Free'}
                  </span>
                );
                const archiveAction = (
                  <button
                    aria-haspopup="dialog"
                    aria-label="Archive question"
                    className="delete-action"
                    disabled={tableBusy || question.status === 'ARCHIVED'}
                    onClick={(event) => confirmArchive(question, event.currentTarget)}
                    title="Archive question"
                    type="button"
                  >
                    <ActionIcon name="archive" />
                    <span className="record-mobile">Archive</span>
                  </button>
                );
                return (
                  <tr key={question.id}>
                    <td>
                      <strong>{question.stem}</strong>
                      <small className="record-desktop">{question.prompt}</small>
                      <div className="record-mobile admin-record-status">{status}</div>
                      <AdminRecordDetails fields={[
                        ['Prompt', question.prompt], ['Client Need', category], ['Clinical topic', question.topic?.name], ['Type', type], ['Access', access],
                      ].filter(([, value]) => value)}>
                        {archiveAction}
                      </AdminRecordDetails>
                    </td>
                    <td className="record-desktop">{category}{question.topic && <small className="record-topic-label">{question.topic.name}</small>}</td>
                    <td className="record-desktop">{type}</td>
                    <td className="record-desktop">{status}</td>
                    <td className="record-desktop">{access}</td>
                    <td>
                      <div className="dashboard-actions">
                        <button
                          aria-busy={loadingQuestion === question.id}
                          aria-label="Edit question"
                          className="icon-button admin-record-action"
                          disabled={tableBusy}
                          onClick={() => openEditor(question.id)}
                          title="Edit question"
                          type="button"
                        >
                          <ActionIcon name="edit" />
                          <span className="record-mobile">Edit</span>
                        </button>
                        <div className="record-desktop admin-record-actions">{archiveAction}</div>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {loading ? (
            <p className="empty-state">Loading questions...</p>
          ) : !questions.length ? (
            <p className="empty-state">No questions found.</p>
          ) : null}
        </div>
        <div className="dashboard-pagination question-pagination">
          <button
            aria-busy={loadingAction === 'previous'}
            disabled={tableBusy || pagination.page <= 1}
            onClick={() =>
              loadQuestions(pagination.page - 1, appliedSearch, appliedFilters, 'previous')
            }
            type="button"
          >
            <ButtonLoader
              loading={loadingAction === 'previous'}
              loadingText="Loading..."
            >
              Previous
            </ButtonLoader>
          </button>
          <span>
            Page {pagination.page} of {pagination.totalPages} ·{' '}
            {pagination.total} questions
          </span>
          <button
            aria-busy={loadingAction === 'next'}
            disabled={tableBusy || pagination.page >= pagination.totalPages}
            onClick={() =>
              loadQuestions(pagination.page + 1, appliedSearch, appliedFilters, 'next')
            }
            type="button"
          >
            <ButtonLoader
              loading={loadingAction === 'next'}
              loadingText="Loading..."
            >
              Next
            </ButtonLoader>
          </button>
        </div>
      </section>
      {(editing !== null || form !== emptyQuestion) && (
        <QuestionEditor
          clinicalTopics={clinicalTopics}
          editing={editing}
          error={error}
          form={form}
          onClose={() => {
            setEditing(null);
            setForm(emptyQuestion);
            setError('');
          }}
          onSave={saveQuestion}
          saving={saving}
          setForm={setForm}
        />
      )}
    </>
  );
}

function MatrixQuestionEditor({ form, setForm }) {
  const matrix = form.content.matrix;

  function commit(nextMatrix, nextAnswers = form.correctAnswers) {
    const validIds = new Set(matrixOptions(nextMatrix).map((option) => option.id));
    setForm({
      ...form,
      content: { ...form.content, matrix: nextMatrix },
      options: matrixOptions(nextMatrix),
      correctAnswers: nextAnswers.filter((id) => validIds.has(id)),
    });
  }

  function updateItem(collection, index, label) {
    commit({
      ...matrix,
      [collection]: matrix[collection].map((item, itemIndex) => itemIndex === index ? { ...item, label } : item),
    });
  }

  function addItem(collection, prefix) {
    const numbers = matrix[collection].map((item) => Number.parseInt(item.id.split('-').pop(), 10) || 0);
    const id = `${prefix}-${Math.max(0, ...numbers) + 1}`;
    commit({ ...matrix, [collection]: [...matrix[collection], { id, label: '' }] });
  }

  function removeItem(collection, id) {
    if (matrix[collection].length <= 2) return;
    commit({ ...matrix, [collection]: matrix[collection].filter((item) => item.id !== id) });
  }

  function toggleAnswer(row, column) {
    const cellId = `${row.id}:${column.id}`;
    if (matrix.mode === 'MULTIPLE_RESPONSE') {
      commit(matrix, form.correctAnswers.includes(cellId)
        ? form.correctAnswers.filter((id) => id !== cellId)
        : [...form.correctAnswers, cellId]);
      return;
    }
    const rowIds = matrix.columns.map((item) => `${row.id}:${item.id}`);
    commit(matrix, [...form.correctAnswers.filter((id) => !rowIds.includes(id)), cellId]);
  }

  return (
    <fieldset className="matrix-editor">
      <legend>Matrix configuration</legend>
      <label className="matrix-mode-field">
        Response mode
        <select value={matrix.mode} onChange={(event) => commit({ ...matrix, mode: event.target.value }, [])}>
          <option value="SINGLE_RESPONSE">One response per row</option>
          <option value="MULTIPLE_RESPONSE">Multiple responses per row</option>
        </select>
      </label>
      <div className="matrix-editor-lists">
        <section>
          <h3>Rows</h3>
          {matrix.rows.map((row, index) => (
            <div key={row.id}>
              <input aria-label={`Matrix row ${index + 1}`} onChange={(event) => updateItem('rows', index, event.target.value)} placeholder={`Clinical finding or action ${index + 1}`} required value={row.label} />
              <button aria-label={`Delete row ${index + 1}`} className="modal-icon-delete" disabled={matrix.rows.length <= 2} onClick={() => removeItem('rows', row.id)} title="Delete row" type="button"><ActionIcon name="delete" size={16} /></button>
            </div>
          ))}
          <button className="modal-inline-button" onClick={() => addItem('rows', 'row')} type="button">Add row</button>
        </section>
        <section>
          <h3>Response columns</h3>
          {matrix.columns.map((column, index) => (
            <div key={column.id}>
              <input aria-label={`Matrix column ${index + 1}`} onChange={(event) => updateItem('columns', index, event.target.value)} placeholder={`Response ${index + 1}`} required value={column.label} />
              <button aria-label={`Delete column ${index + 1}`} className="modal-icon-delete" disabled={matrix.columns.length <= 2} onClick={() => removeItem('columns', column.id)} title="Delete column" type="button"><ActionIcon name="delete" size={16} /></button>
            </div>
          ))}
          <button className="modal-inline-button" onClick={() => addItem('columns', 'column')} type="button">Add column</button>
        </section>
      </div>
      <div className="matrix-key-scroll">
        <table className="matrix-key-table">
          <thead><tr><th>Correct answer key</th>{matrix.columns.map((column) => <th key={column.id}>{column.label || 'Response'}</th>)}</tr></thead>
          <tbody>{matrix.rows.map((row) => <tr key={row.id}><th>{row.label || 'Row'}</th>{matrix.columns.map((column) => { const id = `${row.id}:${column.id}`; return <td key={column.id}><input aria-label={`${row.label || 'Row'}: ${column.label || 'Response'} is correct`} checked={form.correctAnswers.includes(id)} name={`matrix-key-${row.id}`} onChange={() => toggleAnswer(row, column)} type={matrix.mode === 'MULTIPLE_RESPONSE' ? 'checkbox' : 'radio'} /></td>; })}</tr>)}</tbody>
        </table>
      </div>
      <small>Select the correct response or responses for every row.</small>
    </fieldset>
  );
}

function CorrectAnswerIds({ answers, onChange }) {
  const [text, setText] = useState(() => answers.join(', '));

  return (
    <label>
      Correct answer IDs
      <input
        onChange={(event) => {
          const value = event.target.value;
          setText(value);
          onChange(value.split(',').map((id) => id.trim()).filter(Boolean));
        }}
        placeholder="a or a, c"
        required
        value={text}
      />
    </label>
  );
}

function QuestionEditor({ clinicalTopics, editing, error, form, onClose, onSave, saving, setForm }) {
  const [uploadingImage, setUploadingImage] = useState(false);
  const [imageError, setImageError] = useState('');
  const setField = (field, value) => setForm((current) => ({ ...current, [field]: value }));
  const numeric = form.questionType === numericQuestionType;
  const multipleResponse = multipleResponseTypes.includes(form.questionType);
  const numericSettings = form.content.numeric || emptyNumericSettings;
  function changeQuestionType(questionType) {
    const content = { ...form.content };
    if (questionType === numericQuestionType) {
      delete content.matrix;
      content.numeric = emptyNumericSettings;
      setForm({ ...form, questionType, content, options: [], correctAnswers: [], scoringMethod: 'ZERO_ONE' });
      return;
    }
    delete content.numeric;
    const next = {
      ...form, content, questionType,
      ...(numeric ? { options: emptyQuestion.options, correctAnswers: emptyQuestion.correctAnswers } : {}),
    };
    setForm(questionType === 'MATRIX_GRID' ? ensureMatrixForm(next) : next);
  }

  function setNumericSetting(field, value) {
    setField('content', { ...form.content, numeric: { ...numericSettings, [field]: value } });
  }

  function setOption(index, field, value) {
    setForm((current) => ({
      ...current,
      options: current.options.map((option, optionIndex) =>
        optionIndex === index ? { ...option, [field]: value } : option,
      ),
      ...(multipleResponse && field === 'id' && {
        correctAnswers: current.correctAnswers.map((id) =>
          id === current.options[index].id ? value : id,
        ),
      }),
    }));
  }

  function removeOption(index) {
    setForm((current) => ({
      ...current,
      options: current.options.filter((_, optionIndex) => optionIndex !== index),
      ...(multipleResponse && {
        correctAnswers: current.correctAnswers.filter((id) => id !== current.options[index].id),
      }),
    }));
  }

  function addOption() {
    const usedIds = new Set(form.options.map((option) => option.id));
    let number = form.options.length;
    let id;
    do {
      id = number < 26 ? String.fromCharCode(97 + number) : `option-${number + 1}`;
      number += 1;
    } while (usedIds.has(id));
    setField('options', [...form.options, { id, text: '' }]);
  }

  function markCorrect(id, checked) {
    setForm((current) => ({
      ...current,
      correctAnswers: checked
        ? [...current.correctAnswers, id]
        : current.correctAnswers.filter((answer) => answer !== id),
    }));
  }

  async function handleQuestionImage(event) {
    const file = event.target.files?.[0];
    if (!file) return;
    setUploadingImage(true);
    setImageError('');
    try {
      const uploaded = await uploadQuestionImage(file);
      setForm((current) => ({
        ...current,
        content: {
          ...(current.content || {}),
          image: {
            key: uploaded.key,
            url: uploaded.url,
            alt: current.content?.image?.alt || '',
            caption: current.content?.image?.caption || '',
          },
        },
      }));
    } catch (uploadError) {
      setImageError(uploadError.message);
    } finally {
      setUploadingImage(false);
      event.target.value = '';
    }
  }

  function updateImage(field, value) {
    setForm((current) => ({
      ...current,
      content: {
        ...(current.content || {}),
        image: { ...(current.content?.image || {}), [field]: value },
      },
    }));
  }

  function removeImage() {
    setForm((current) => {
      const content = { ...(current.content || {}) };
      delete content.image;
      return { ...current, content };
    });
    setImageError('');
  }
  return (
    <div className="admin-modal-backdrop">
      <form className="admin-modal question-editor" onSubmit={onSave}>
        <div className="modal-heading">
          <div>
            <span className="category-label">Question editor</span>
            <h2>{editing ? 'Edit Question' : 'Add Question'}</h2>
          </div>
          <button aria-label="Close question editor" className="modal-close-button" disabled={saving} onClick={onClose} title="Close" type="button">
            <ActionIcon name="close" />
          </button>
        </div>
        {error && <p className="error-text" role="alert">{error}</p>}
        <div className="question-form-grid">
          <label>
            External ID
            <input
              value={form.externalId}
              onChange={(event) => setField('externalId', event.target.value)}
              placeholder="Optional unique ID"
            />
          </label>
          <label>
            Status
            <select
              value={form.status}
              onChange={(event) => setField('status', event.target.value)}
            >
              <option>DRAFT</option>
              <option>PUBLISHED</option>
              <option>ARCHIVED</option>
            </select>
          </label>
          <label className="full-field">
            Scenario / stem
            <textarea
              required
              value={form.stem}
              onChange={(event) => setField('stem', event.target.value)}
            />
          </label>
          <label className="full-field">
            Question prompt
            <textarea
              required
              value={form.prompt}
              onChange={(event) => setField('prompt', event.target.value)}
            />
          </label>
          <fieldset className="question-image-field full-field">
            <legend>Question image <span>Optional</span></legend>
            {form.content?.image?.url ? (
              <div className="question-image-editor-preview">
                <img alt={form.content.image.alt || 'Question preview'} src={form.content.image.url} />
                <div>
                  <label>
                    Alternative text
                    <input
                      onChange={(event) => updateImage('alt', event.target.value)}
                      placeholder="Describe the clinical information shown"
                      required
                      value={form.content.image.alt || ''}
                    />
                  </label>
                  <label>
                    Caption
                    <input
                      onChange={(event) => updateImage('caption', event.target.value)}
                      placeholder="Optional caption shown below the image"
                      value={form.content.image.caption || ''}
                    />
                  </label>
                  <button aria-label="Remove question image" className="modal-icon-delete question-image-remove" disabled={saving || uploadingImage} onClick={removeImage} title="Remove image" type="button">
                    <ActionIcon name="delete" size={17} />
                  </button>
                </div>
              </div>
            ) : (
              <p>Upload an ECG, clinical photograph, diagram, chart, or other image the student must analyse.</p>
            )}
            <label className="question-image-upload">
              <input accept="image/jpeg,image/png,image/gif,image/webp" disabled={saving || uploadingImage} onChange={handleQuestionImage} type="file" />
              <span className="secondary-button">
                <ButtonLoader loading={uploadingImage} loadingText="Uploading to AWS...">
                  {form.content?.image?.url ? 'Replace image' : 'Upload question image'}
                </ButtonLoader>
              </span>
            </label>
            <small>JPEG, PNG, GIF, or WebP. Maximum size 5 MB.</small>
            {imageError && <p className="error-text">{imageError}</p>}
          </fieldset>
          <label>
            Client need
            <select
              value={form.clientNeed}
              onChange={(event) => setField('clientNeed', event.target.value)}
            >
              {clientNeeds.map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <label>
            Clinical topic
            <select disabled={!clinicalTopics} value={form.topicId} onChange={(event) => setField('topicId', event.target.value)}>
              <option value="">No clinical topic</option>
              {clinicalTopics?.map((topic) => <option key={topic.id} value={topic.id}>{topic.name}</option>)}
              {form.topicId && !clinicalTopics?.some((topic) => topic.id === Number(form.topicId)) && (
                <option value={form.topicId}>Current topic</option>
              )}
            </select>
          </label>
          <label>
            Question type
            <select
              value={form.questionType}
              onChange={(event) => changeQuestionType(event.target.value)}
            >
              {questionTypes.map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <label>
            Scoring
            <select
              disabled={numeric}
              value={form.scoringMethod}
              onChange={(event) =>
                setField('scoringMethod', event.target.value)
              }
            >
              <option value="ZERO_ONE">Zero/one</option>
              <option value="PLUS_MINUS">Plus/minus</option>
              <option value="RATIONALE">Rationale</option>
            </select>
          </label>
          <label>
            Access
            <select
              value={form.accessTier}
              onChange={(event) => setField('accessTier', event.target.value)}
            >
              <option value="FREE">Free</option>
              <option value="PREMIUM">Premium</option>
            </select>
          </label>
          <label>
            Difficulty (0–1)
            <input
              max="1"
              min="0"
              onChange={(event) => setField('difficulty', event.target.value)}
              required
              step="0.1"
              type="number"
              value={form.difficulty}
            />
          </label>
        </div>
        {numeric ? (
          <fieldset className="numeric-question-settings question-form-grid">
            <legend>Numeric answer</legend>
            <label>
              Correct answer
              <input inputMode="decimal" maxLength={32} onChange={(event) => setField('correctAnswers', [event.target.value])} required value={form.correctAnswers[0] ?? ''} />
            </label>
            <label>
              Unit (optional)
              <input maxLength={30} onChange={(event) => setNumericSetting('unit', event.target.value)} placeholder="mL" value={numericSettings.unit ?? ''} />
            </label>
            <label>
              Required decimal places
              <select onChange={(event) => setNumericSetting('decimalPlaces', Number(event.target.value))} value={numericSettings.decimalPlaces}>
                <option value={0}>0 (whole number)</option>
                <option value={1}>1 decimal place</option>
                <option value={2}>2 decimal places</option>
              </select>
            </label>
            <small className="full-field">Enter the rounded answer with the required decimal places, including any trailing zeros.</small>
          </fieldset>
        ) : form.questionType === 'MATRIX_GRID' ? (
          <MatrixQuestionEditor form={ensureMatrixForm(form)} setForm={setForm} />
        ) : <fieldset className="question-options">
          <legend>Answer options</legend>
          {form.options.map((option, index) => (
            <div className={multipleResponse ? 'question-option-with-key' : undefined} key={index}>
              <input
                aria-label={`Option ${index + 1} ID`}
                onChange={(event) => setOption(index, 'id', event.target.value)}
                required
                value={option.id}
              />
              <input
                aria-label={`Option ${index + 1} text`}
                onChange={(event) =>
                  setOption(index, 'text', event.target.value)
                }
                required
                value={option.text}
              />
              {form.questionType === 'CLOZE_DROP_DOWN' && (
                <input
                  aria-label={`Option ${index + 1} response group`}
                  onChange={(event) =>
                    setOption(index, 'group', event.target.value)
                  }
                  placeholder="Row or blank label"
                  required
                  value={option.group || ''}
                />
              )}
              {multipleResponse && (
                <label className="question-option-correct">
                  <input
                    aria-label={`Mark option ${index + 1} correct`}
                    checked={form.correctAnswers.includes(option.id)}
                    onChange={(event) => markCorrect(option.id, event.target.checked)}
                    type="checkbox"
                  />
                  Correct
                </label>
              )}
              <button
                aria-label={`Remove option ${index + 1}`}
                className="icon-button delete-action"
                disabled={form.options.length <= 2}
                onClick={() => removeOption(index)}
                type="button"
                title="Remove option"
              >
                <ActionIcon name="delete" />
              </button>
            </div>
          ))}
          <button
            className="modal-inline-button"
            onClick={addOption}
            type="button"
          >
            Add option
          </button>
        </fieldset>}
        {!numeric && !multipleResponse && form.questionType !== 'MATRIX_GRID' && (
          <CorrectAnswerIds
            answers={form.correctAnswers}
            key={form.questionType}
            onChange={(answers) => setField('correctAnswers', answers)}
          />
        )}
        <Suspense fallback={<p role="status">Loading rationale editor…</p>}>
          <RichTextEditor
            allowImages
            disabled={saving}
            label="Rationale"
            onChange={(value) => setField('rationale', value)}
            placeholder="Explain how to arrive at the correct answer…"
            value={form.rationale}
          />
        </Suspense>
        <div className="question-editor-actions">
          <button
            className="secondary-button"
            disabled={saving}
            onClick={onClose}
            type="button"
          >
            Cancel
          </button>
          <button className="modal-primary-button" aria-busy={saving} disabled={saving} type="submit">
            <ButtonLoader loading={saving} loadingText="Saving...">
              {editing ? 'Save Changes' : 'Create Question'}
            </ButtonLoader>
          </button>
        </div>
      </form>
    </div>
  );
}
