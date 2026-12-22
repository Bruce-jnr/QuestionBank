const { logError } = require('../utils/logError');
const { z } = require('zod');
const prisma = require('../src/config/database');
const { calculateScore } = require('../utils/scoringEngine');
const { rationaleWithMedia } = require('../utils/questionMedia');
const { numericQuestionType, validNumericSubmission } = require('../utils/numericAnswer');
const {
  clientNeeds,
  questionTypes,
  sampleQuestions,
  studyQuestion,
} = require('../utils/studyQuestions');

const defaultQuestionCount = 5;

const startSchema = z.object({
  clientNeed: z.enum(clientNeeds).nullable().optional(),
  questionType: z.enum(questionTypes).nullable().optional(),
  questionCount: z
    .union([z.number(), z.string().trim().regex(/^\d+$/).transform(Number)])
    .pipe(z.number().int().min(1))
    .optional(),
});

const answerSchema = z.object({
  questionId: z.string().uuid(),
  selected: z.array(z.string()).min(1),
});

async function getAvailability(req, res) {
  try {
    const groups = await prisma.question.groupBy({
      by: ['client_need', 'question_type'],
      where: { status: 'PUBLISHED', access_tier: 'FREE' },
      _count: { id: true },
    });
    const total = groups.reduce((sum, group) => sum + group._count.id, 0);
    return res.json({
      maxQuestions: total,
      total,
      combinations: groups.map((group) => ({
        clientNeed: group.client_need,
        questionType: group.question_type,
        count: group._count.id,
      })),
    });
  } catch (error) {
    logError('Guest question availability error:', error, req);
    return res
      .status(500)
      .json({ error: 'Unable to load guest question availability' });
  }
}

async function startPreview(req, res) {
  const result = startSchema.safeParse(req.body);
  if (!result.success)
    return res
      .status(400)
      .json({ error: result.error.issues[0]?.message || 'Invalid selection' });

  try {
    const questions = await prisma.question.findMany({
      where: {
        status: 'PUBLISHED',
        access_tier: 'FREE',
        ...(result.data.clientNeed
          ? { client_need: result.data.clientNeed }
          : {}),
        ...(result.data.questionType
          ? { question_type: result.data.questionType }
          : {}),
      },
      select: {
        id: true,
        stem: true,
        prompt: true,
        options: true,
        content: true,
        client_need: true,
        question_type: true,
      },
    });
    const availableCount = questions.length;
    if (!availableCount)
      return res
        .status(409)
        .json({ error: 'No free questions are available for this selection' });
    const questionCount =
      result.data.questionCount ??
      Math.min(defaultQuestionCount, availableCount);
    if (questionCount > availableCount) {
      return res
        .status(409)
        .json({
          error: `Enter a whole number from 1 to ${availableCount} for this selection`,
        });
    }
    const selected = sampleQuestions(questions, questionCount);
    return res.json({ questions: selected.map(studyQuestion) });
  } catch (error) {
    logError('Start guest preview error:', error, req);
    return res.status(500).json({ error: 'Unable to start guest practice' });
  }
}

async function submitAnswer(req, res) {
  const result = answerSchema.safeParse(req.body);
  if (!result.success)
    return res
      .status(400)
      .json({ error: result.error.issues[0]?.message || 'Invalid answer' });

  try {
    const question = await prisma.question.findFirst({
      where: {
        id: result.data.questionId,
        status: 'PUBLISHED',
        access_tier: 'FREE',
      },
    });
    if (!question)
      return res.status(404).json({ error: 'Free question not found' });
    if (question.question_type === numericQuestionType && !validNumericSubmission(result.data.selected)) {
      return res.status(400).json({ error: 'Enter one number using a decimal point when needed.' });
    }
    const score = calculateScore(
      question.scoring_method,
      result.data.selected,
      question.correct_answers,
      question.question_type,
    );
    return res.json({
      ...score,
      correctAnswers: question.correct_answers,
      rationale: rationaleWithMedia(question.rationale),
    });
  } catch (error) {
    logError('Guest answer error:', error, req);
    return res.status(500).json({ error: 'Unable to grade the answer' });
  }
}

module.exports = { getAvailability, startPreview, submitAnswer };
