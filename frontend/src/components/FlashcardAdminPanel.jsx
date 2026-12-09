import { useEffect, useRef, useState } from 'react';
import { getAdminCategories, getAdminFlashcardDeck, getAdminFlashcardDecks, saveFlashcardDeck } from '../services/api';
import ButtonLoader from './ButtonLoader';
import './Flashcards.css';

const emptyDeck = { title: '', description: '', topicId: '', accessTier: 'FREE', status: 'DRAFT', cards: [] };
const statusLabels = { DRAFT: 'Draft', PUBLISHED: 'Published', ARCHIVED: 'Archived' };

export default function FlashcardAdminPanel() {
  const [library, setLibrary] = useState(null);
  const [editor, setEditor] = useState(null);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let active = true;
    Promise.all([getAdminFlashcardDecks(), getAdminCategories('STUDY')])
      .then(([decks, topics]) => {
        if (active) setLibrary({ decks: decks.decks, topics: topics.categories });
      })
      .catch((failure) => {
        if (active) setError(failure.message);
      });
    return () => { active = false; };
  }, [reload]);

  async function openDeck(id) {
    setBusy(id);
    setNotice('');
    setError('');
    try {
      const { deck } = await getAdminFlashcardDeck(id);
      setEditor({ ...deck, description: deck.description || '', topicId: String(deck.topic?.id ?? '') });
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy('');
    }
  }

  async function submitDeck(form) {
    setBusy('save');
    setError('');
    try {
      const { deck } = await saveFlashcardDeck(editor.id, {
        ...form,
        topicId: form.topicId ? Number(form.topicId) : null,
        cards: form.cards.map(({ prompt, answer }) => ({ prompt, answer })),
      });
      setLibrary((current) => ({
        ...current,
        decks: [deck, ...current.decks.filter(({ id }) => id !== deck.id)],
      }));
      setEditor(null);
      setNotice(deck.status === 'PUBLISHED' ? 'Deck saved and published.' : 'Deck saved.');
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy('');
    }
  }

  if (editor) {
    return (
      <DeckEditor
        deck={editor}
        error={error}
        saving={busy === 'save'}
        topics={library.topics}
        onCancel={() => { setEditor(null); setError(''); }}
        onSave={submitDeck}
      />
    );
  }

  return (
    <section className="flashcards flashcards-admin">
      <header className="dashboard-heading">
        <div><h1>Flashcards</h1><p>Manage the decks students can review in the Student Area.</p></div>
        <button disabled={!library || Boolean(busy)} onClick={() => {
          setError('');
          setNotice('');
          setEditor(emptyDeck);
        }} type="button">New deck</button>
      </header>
      {notice && <p className="flashcard-notice" role="status">{notice}</p>}
      {error && <p className="error-text" role="alert">{error}</p>}
      {!library ? (
        <div className="flashcard-surface flashcard-state">
          {error
            ? <button className="flashcard-button" onClick={() => { setError(''); setReload((value) => value + 1); }} type="button">Try again</button>
            : <p role="status">Loading decks…</p>}
        </div>
      ) : library.decks.length ? (
        <ul className="flashcard-surface flashcard-list" aria-label="Flashcard decks">
          {library.decks.map((deck) => (
            <li className="flashcard-list-row" key={deck.id}>
              <div>
                <h2>{deck.title}</h2>
                <p>{deck.topic?.name || 'General review'} · {deck.cardCount} {deck.cardCount === 1 ? 'card' : 'cards'}</p>
              </div>
              <div className="flashcard-row-actions">
                <span className={`flashcard-status ${deck.status.toLowerCase()}`}>{statusLabels[deck.status]}</span>
                <span className="flashcard-tier">{deck.accessTier === 'PREMIUM' ? 'Premium' : 'Free'}</span>
                <button aria-label={`Edit ${deck.title}`} className="flashcard-button" disabled={Boolean(busy)} onClick={() => openDeck(deck.id)} type="button">
                  <ButtonLoader loading={busy === deck.id} loadingText="Opening…">Edit</ButtonLoader>
                </button>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <div className="flashcard-surface flashcard-state"><h2>No decks yet</h2><p>Create your first deck with New deck, then add prompts and answers.</p></div>
      )}
    </section>
  );
}

function DeckEditor({ deck, topics, error, saving, onCancel, onSave }) {
  const [form, setForm] = useState(deck);
  const nextCardId = useRef(0);
  const cardToFocus = useRef(null);
  const addButton = useRef(null);
  const heading = useRef(null);
  const [validation, setValidation] = useState('');

  useEffect(() => { heading.current?.focus(); }, []);

  function setField(name, value) {
    setForm((current) => ({ ...current, [name]: value }));
    setValidation('');
  }

  function addCard() {
    const id = `new-${nextCardId.current++}`;
    cardToFocus.current = id;
    setField('cards', [...form.cards, { id, prompt: '', answer: '' }]);
  }

  function updateCard(id, field, value) {
    setField('cards', form.cards.map((card) => card.id === id ? { ...card, [field]: value } : card));
  }

  function submit(event) {
    event.preventDefault();
    if (form.status === 'PUBLISHED' && form.cards.length === 0) {
      setValidation('Add at least one card before publishing.');
      addButton.current?.focus();
      return;
    }
    onSave(form);
  }

  return (
    <section className="flashcards flashcards-admin">
      <header className="dashboard-heading">
        <div><h1 ref={heading} tabIndex={-1}>{deck.id ? 'Edit flashcard deck' : 'New flashcard deck'}</h1></div>
      </header>
      <form className="flashcard-editor" onSubmit={submit}>
        <fieldset className="flashcard-surface flashcard-form-body" disabled={saving}>
          <legend>Deck details</legend>
          <label>Title<input maxLength={160} required value={form.title} onChange={(event) => setField('title', event.target.value)} /></label>
          <label>Description <span className="flashcard-optional">(optional)</span><textarea maxLength={1000} rows={2} value={form.description} onChange={(event) => setField('description', event.target.value)} /></label>
          <div className="flashcard-settings-grid">
            <label>Study topic<select value={form.topicId} onChange={(event) => setField('topicId', event.target.value)}>
              <option value="">General review</option>
              {topics.map((topic) => <option key={topic.id} value={topic.id}>{topic.name}</option>)}
            </select></label>
            <label>Access<select value={form.accessTier} onChange={(event) => setField('accessTier', event.target.value)}>
              <option value="FREE">Free</option><option value="PREMIUM">Premium</option>
            </select></label>
            <label>Status<select value={form.status} onChange={(event) => setField('status', event.target.value)}>
              {Object.entries(statusLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select></label>
          </div>
          <p className="flashcard-help">Only published decks appear for students.</p>
        </fieldset>
        <fieldset className="flashcard-surface flashcard-form-body" disabled={saving}>
          <legend>Cards</legend>
          {!form.cards.length && <p className="flashcard-help">Add a prompt and answer for each card.</p>}
          {form.cards.map((card, index) => (
            <div className="flashcard-edit-row" key={card.id} role="group" aria-label={`Card ${index + 1}`}>
              <div className="flashcard-edit-heading">
                <h2>Card {index + 1}</h2>
                <button
                  aria-label={`Remove card ${index + 1}`}
                  className="flashcard-button"
                  onClick={() => {
                    setField('cards', form.cards.filter(({ id }) => id !== card.id));
                    addButton.current?.focus();
                  }}
                  type="button"
                >Remove</button>
              </div>
              <label>Prompt<textarea
                ref={(input) => {
                  if (input && cardToFocus.current === card.id) {
                    cardToFocus.current = null;
                    input.focus();
                  }
                }}
                maxLength={1000} required rows={2} value={card.prompt}
                onChange={(event) => updateCard(card.id, 'prompt', event.target.value)}
              /></label>
              <label>Answer<textarea maxLength={3000} required rows={3} value={card.answer} onChange={(event) => updateCard(card.id, 'answer', event.target.value)} /></label>
            </div>
          ))}
          <button className="flashcard-button" disabled={form.cards.length >= 100} onClick={addCard} ref={addButton} type="button">Add card</button>
          {form.cards.length >= 100 && <p className="flashcard-help">This deck has reached its 100-card limit.</p>}
        </fieldset>
        {(validation || error) && <p className="error-text" role="alert">{validation || error}</p>}
        <div className="flashcard-editor-actions">
          <button className="flashcard-button" disabled={saving} onClick={onCancel} type="button">Cancel</button>
          <button aria-busy={saving} className="flashcard-button is-primary" disabled={saving} type="submit">
            <ButtonLoader loading={saving} loadingText="Saving…">Save deck</ButtonLoader>
          </button>
        </div>
      </form>
    </section>
  );
}
