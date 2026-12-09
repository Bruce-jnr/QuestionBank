const express = require('express');
const { z } = require('zod');
const { authenticateStudent, authenticateToken } = require('../middleware/auth');
const {
  getAdminDeck,
  getStudentDeck,
  listAdminDecks,
  listStudentDecks,
  requireActiveStudent,
  saveDeck,
} = require('../controllers/flashcardController');

function validateDeckId(req, res, next) {
  if (!z.uuid().safeParse(req.params.id).success) {
    return res.status(400).json({ error: 'Invalid flashcard deck ID' });
  }
  return next();
}

const adminRouter = express.Router();
adminRouter.use(authenticateToken);
adminRouter.get('/decks', listAdminDecks);
adminRouter.post('/decks', saveDeck);
adminRouter.get('/decks/:id', validateDeckId, getAdminDeck);
adminRouter.put('/decks/:id', validateDeckId, saveDeck);

const studentRouter = express.Router();
studentRouter.use(authenticateStudent, requireActiveStudent);
studentRouter.get('/decks', listStudentDecks);
studentRouter.get('/decks/:id', validateDeckId, getStudentDeck);

module.exports = { adminRouter, studentRouter };
