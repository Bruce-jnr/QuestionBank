const { z } = require('zod');
const prisma = require('../src/config/database');

const cardSchema = z.object({
  prompt: z.string().trim().min(1, 'Each card needs a prompt').max(1000),
  answer: z.string().trim().min(1, 'Each card needs an answer').max(3000),
});

const deckSchema = z.object({
  title: z.string().trim().min(1, 'Enter a deck title').max(160),
  description: z.string().trim().max(1000).optional().default(''),
  topicId: z.number().int().positive().nullable(),
  accessTier: z.enum(['FREE', 'PREMIUM']),
  status: z.enum(['DRAFT', 'PUBLISHED', 'ARCHIVED']),
  cards: z.array(cardSchema).max(100),
}).refine((deck) => deck.status !== 'PUBLISHED' || deck.cards.length > 0, {
  path: ['cards'],
  message: 'Add at least one card before publishing',
});

const deckSummary = {
  id: true,
  title: true,
  description: true,
  access_tier: true,
  status: true,
  topic: { select: { id: true, name: true } },
  _count: { select: { cards: true } },
};

const orderedCards = {
  orderBy: { position: 'asc' },
  select: { id: true, prompt: true, answer: true },
};

function serializeDeck(deck) {
  return {
    id: deck.id,
    title: deck.title,
    description: deck.description,
    topic: deck.topic,
    accessTier: deck.access_tier,
    status: deck.status,
    cardCount: deck._count.cards,
    ...(deck.cards ? { cards: deck.cards } : {}),
  };
}

async function listAdminDecks(req, res) {
  const decks = await prisma.flashcardDeck.findMany({
    select: deckSummary,
    orderBy: [{ updated_at: 'desc' }, { id: 'asc' }],
  });
  return res.json({ decks: decks.map(serializeDeck) });
}

async function getAdminDeck(req, res) {
  const deck = await prisma.flashcardDeck.findUnique({
    where: { id: req.params.id },
    select: { ...deckSummary, cards: orderedCards },
  });
  if (!deck) return res.status(404).json({ error: 'Flashcard deck not found' });
  return res.json({ deck: serializeDeck(deck) });
}

async function saveDeck(req, res) {
  const input = deckSchema.safeParse(req.body);
  if (!input.success) {
    return res.status(400).json({ error: input.error.issues[0].message });
  }
  const { title, description, topicId, accessTier, status, cards } = input.data;
  if (topicId !== null) {
    const topic = await prisma.category.findFirst({
      where: { id: topicId, type: 'STUDY' },
      select: { id: true },
    });
    if (!topic) return res.status(400).json({ error: 'Select an existing study topic' });
  }

  const data = {
    title,
    description: description || null,
    topic_id: topicId,
    access_tier: accessTier,
    status,
  };
  const cardRows = cards.map((card, position) => ({ ...card, position }));
  const select = { ...deckSummary, cards: orderedCards };

  try {
    const deck = req.params.id
      ? await prisma.$transaction(async (transaction) => {
        await transaction.flashcardDeck.update({ where: { id: req.params.id }, data });
        await transaction.flashcard.deleteMany({ where: { deck_id: req.params.id } });
        return transaction.flashcardDeck.update({
          where: { id: req.params.id },
          data: { cards: { create: cardRows } },
          select,
        });
      })
      : await prisma.flashcardDeck.create({ data: { ...data, cards: { create: cardRows } }, select });
    return res.status(req.params.id ? 200 : 201).json({ deck: serializeDeck(deck) });
  } catch (error) {
    if (error.code === 'P2025') return res.status(404).json({ error: 'Flashcard deck not found' });
    if (error.code === 'P2003') return res.status(400).json({ error: 'The study topic is no longer available' });
    throw error;
  }
}

async function requireActiveStudent(req, res, next) {
  const student = await prisma.student.findUnique({
    where: { id: req.user.userId },
    select: { status: true, access_tier: true, premium_until: true },
  });
  if (!student || student.status !== 'ACTIVE') {
    return res.status(403).json({ error: 'Student account is unavailable' });
  }
  req.hasFlashcardPremium = student.access_tier === 'PREMIUM'
    && (!student.premium_until || student.premium_until > new Date());
  return next();
}

async function listStudentDecks(req, res) {
  const decks = await prisma.flashcardDeck.findMany({
    where: { status: 'PUBLISHED', cards: { some: {} } },
    select: deckSummary,
    orderBy: [{ title: 'asc' }, { id: 'asc' }],
  });
  return res.json({
    decks: decks.map((deck) => ({
      ...serializeDeck(deck),
      locked: deck.access_tier === 'PREMIUM' && !req.hasFlashcardPremium,
    })),
  });
}

async function getStudentDeck(req, res) {
  const published = { id: req.params.id, status: 'PUBLISHED', cards: { some: {} } };
  const deck = await prisma.flashcardDeck.findFirst({
    where: { ...published, ...(!req.hasFlashcardPremium ? { access_tier: 'FREE' } : {}) },
    select: { ...deckSummary, cards: orderedCards },
  });
  if (deck) return res.json({ deck: serializeDeck(deck) });
  const locked = !req.hasFlashcardPremium && await prisma.flashcardDeck.findFirst({
    where: { ...published, access_tier: 'PREMIUM' },
    select: { id: true },
  });
  if (locked) return res.status(403).json({ error: 'This deck requires Premium access' });
  return res.status(404).json({ error: 'Flashcard deck not found' });
}

module.exports = { getAdminDeck, getStudentDeck, listAdminDecks, listStudentDecks, requireActiveStudent, saveDeck };
