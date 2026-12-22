const express = require('express');
const {
  archiveQuestion,
  createQuestion,
  getQuestion,
  getQuestionSummary,
  importQuestions,
  listQuestions,
  updateQuestion,
} = require('../controllers/questionController');
const { authenticateToken } = require('../middleware/auth');

const router = express.Router();

router.use(authenticateToken);
router.get('/', listQuestions);
router.get('/summary', getQuestionSummary);
router.get('/:id', getQuestion);
router.post('/', createQuestion);
router.post('/import', importQuestions);
router.patch('/:id', updateQuestion);
router.delete('/:id', archiveQuestion);

module.exports = router;
