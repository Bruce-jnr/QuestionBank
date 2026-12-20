const { ClientNeedCategory, QuestionType } = require('../generated/prisma');
const { questionContentWithMedia } = require('./questionMedia');
const { numericQuestionType } = require('./numericAnswer');

const clientNeeds = Object.values(ClientNeedCategory);
const questionTypes = Object.values(QuestionType);

function sampleQuestions(questions, count) {
  const pool = [...questions];
  for (let index = pool.length - 1; index > 0; index -= 1) {
    const other = Math.floor(Math.random() * (index + 1));
    [pool[index], pool[other]] = [pool[other], pool[index]];
  }
  return pool.slice(0, count);
}

function studyQuestion(question) {
  const content = questionContentWithMedia(question.content);
  const numeric = question.question_type === numericQuestionType;
  const { unit = '', decimalPlaces = 0 } = content.numeric || {};
  return {
    id: question.id,
    stem: question.stem,
    prompt: question.prompt,
    options: numeric ? [] : question.options,
    content: numeric ? { ...content, numeric: { unit, decimalPlaces } } : content,
    clientNeed: question.client_need,
    questionType: question.question_type,
  };
}

module.exports = { clientNeeds, questionTypes, sampleQuestions, studyQuestion };
