import { useEffect, useRef, useState } from 'react';
import { getStudentFlashcardDeck, getStudentFlashcardDecks } from '../services/api';
import ButtonLoader from './ButtonLoader';
import { publicUrl } from '../utils/portals';
import './Flashcards.css';

export default function FlashcardStudyPanel() {
  const [decks, setDecks] = useState(null);
  const [topic, setTopic] = useState('');
  const [deck, setDeck] = useState(null);
  const [pending, setPending] = useState('');
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);
  const libraryHeading = useRef(null);
  const returning = useRef(false);

  useEffect(() => {
    const controller = new AbortController();
    getStudentFlashcardDecks(controller.signal)
      .then((data) => setDecks(data.decks))
      .catch((failure) => {
        if (!controller.signal.aborted) setError(failure.message);
      });
    return () => controller.abort();
  }, [reload]);

  useEffect(() => {
    if (!deck && returning.current) {
      returning.current = false;
      libraryHeading.current?.focus();
    }
  }, [deck]);

  async function startReview(id) {
    setPending(id);
    setError('');
    try {
      const result = await getStudentFlashcardDeck(id);
      setDeck(result.deck);
    } catch (failure) {
      setError(failure.message);
    } finally {
      setPending('');
    }
  }

  if (deck) {
    return <DeckReview deck={deck} onExit={() => { returning.current = true; setDeck(null); }} />;
  }

  const topics = [...new Map((decks || []).filter((item) => item.topic)
    .map((item) => [item.topic.id, item.topic.name]))]
    .sort((first, second) => first[1].localeCompare(second[1]));
  const visible = (decks || []).filter((item) => !topic || String(item.topic?.id) === topic);

  return (
    <section className="flashcards flashcards-student" aria-labelledby="flashcard-library-heading">
      <header className="flashcard-section-heading">
        <h2 id="flashcard-library-heading" ref={libraryHeading} tabIndex={-1}>Choose a deck</h2>
        {topics.length > 0 && (
          <label className="flashcard-topic-filter">Study topic
            <select value={topic} onChange={(event) => setTopic(event.target.value)}>
              <option value="">All topics</option>
              {topics.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
            </select>
          </label>
        )}
      </header>
      {error && <p className="student-error" role="alert">{error}</p>}
      {decks === null ? (
        <div className="flashcard-surface flashcard-state">
          {error
            ? <button className="flashcard-button" onClick={() => { setError(''); setReload((value) => value + 1); }} type="button">Try again</button>
            : <p role="status">Loading decks…</p>}
        </div>
      ) : visible.length ? (
        <ul className="flashcard-surface flashcard-list" aria-label="Available flashcard decks">
          {visible.map((item) => (
            <li className="flashcard-list-row" key={item.id}>
              <div>
                <h3>{item.title}</h3>
                <p>{item.topic?.name || 'General review'} · {item.cardCount} {item.cardCount === 1 ? 'card' : 'cards'}</p>
                {item.description && <p className="flashcard-description">{item.description}</p>}
              </div>
              <div className="flashcard-row-actions">
                <span className="flashcard-tier">{item.accessTier === 'PREMIUM' ? 'Premium' : 'Free'}</span>
                {item.locked ? <a className="flashcard-button" href={publicUrl('/pricing')}>View plans</a> : (
                  <button aria-label={`Review ${item.title}`} className="flashcard-button is-primary" disabled={Boolean(pending)} onClick={() => startReview(item.id)} type="button">
                    <ButtonLoader loading={pending === item.id} loadingText="Opening…">Review deck</ButtonLoader>
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <div className="flashcard-surface flashcard-state">
          <h3>{topic ? 'No decks for this topic' : 'No flashcard decks yet'}</h3>
          {topic
            ? <button className="flashcard-button" onClick={() => setTopic('')} type="button">Show all topics</button>
            : <p>Published decks will appear here when your administrator adds them.</p>}
        </div>
      )}
    </section>
  );
}

function DeckReview({ deck, onExit }) {
  const [queue, setQueue] = useState(deck.cards);
  const [revealed, setRevealed] = useState(false);
  const [restarts, setRestarts] = useState(0);
  const heading = useRef(null);
  const answer = useRef(null);
  const card = queue[0];
  const reviewed = deck.cards.length - queue.length;

  useEffect(() => {
    if (revealed) answer.current?.focus();
    else heading.current?.focus();
  }, [revealed, card, restarts]);

  function rate(learned) {
    setQueue((current) => learned ? current.slice(1) : [...current.slice(1), current[0]]);
    setRevealed(false);
  }

  return (
    <section className="flashcards flashcard-review">
      <button className="flashcard-button" onClick={onExit} type="button">Back to decks</button>
      {!card ? (
        <div className="flashcard-surface flashcard-state flashcard-complete">
          <h2 ref={heading} tabIndex={-1}>Deck complete</h2>
          <p>You marked all {deck.cards.length} {deck.cards.length === 1 ? 'card' : 'cards'} as learned in {deck.title}.</p>
          <button className="flashcard-button is-primary" onClick={() => {
            setQueue(deck.cards);
            setRestarts((value) => value + 1);
          }} type="button">Review again</button>
        </div>
      ) : (
        <>
          <header className="flashcard-review-heading">
            <h2>{deck.title}</h2>
            <p role="status">{reviewed} of {deck.cards.length} learned</p>
            <progress aria-label="Cards learned" max={deck.cards.length} value={reviewed} />
          </header>
          <div className="flashcard-surface flashcard-face">
            <h3 ref={heading} tabIndex={-1}>{card.prompt}</h3>
            {revealed && (
              <div className="flashcard-answer">
                <h4 ref={answer} tabIndex={-1}>Answer</h4>
                <p>{card.answer}</p>
              </div>
            )}
          </div>
          <div className="flashcard-review-actions">
            {revealed ? (
              <>
                <button className="flashcard-button" onClick={() => rate(false)} type="button">Study again</button>
                <button className="flashcard-button is-primary" onClick={() => rate(true)} type="button">Got it</button>
              </>
            ) : (
              <button className="flashcard-button is-primary" onClick={() => setRevealed(true)} type="button">Show answer</button>
            )}
          </div>
        </>
      )}
    </section>
  );
}
