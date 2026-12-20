const { numericQuestionType, parseNumericAnswer } = require('./numericAnswer');

function uniqueValues(values) {
  if (!Array.isArray(values)) return [];
  return [...new Set(values.map(String))];
}

function calculateScore(scoringMethod, selectedValues, correctValues, questionType) {
  if (questionType === numericQuestionType) {
    const submitted = selectedValues?.length === 1 && parseNumericAnswer(selectedValues[0]);
    const expected = correctValues?.length === 1 && parseNumericAnswer(correctValues[0]);
    const isCorrect = Boolean(submitted && expected && submitted.value === expected.value);
    return { isCorrect, pointsEarned: Number(isCorrect), pointsPossible: 1 };
  }

  const selected = uniqueValues(selectedValues);
  const correct = uniqueValues(correctValues);
  const correctSet = new Set(correct);
  const selectedSet = new Set(selected);
  const exactMatch = selected.length === correct.length
    && (questionType === 'DRAG_DROP'
      ? selected.every((value, index) => value === correct[index])
      : selected.every((value) => correctSet.has(value)));

  if (scoringMethod === 'PLUS_MINUS') {
    const correctSelections = selected.filter((value) => correctSet.has(value)).length;
    const incorrectSelections = selected.filter((value) => !correctSet.has(value)).length;
    const pointsPossible = Math.max(correct.length, 1);
    const pointsEarned = Math.max(0, Math.min(pointsPossible, correctSelections - incorrectSelections));
    return { isCorrect: exactMatch, pointsEarned, pointsPossible };
  }

  if (scoringMethod === 'RATIONALE') {
    const pointsPossible = Math.max(correct.length, 1);
    const pointsEarned = correct.reduce(
      (total, value) => total + (selectedSet.has(value) ? 1 : 0),
      0,
    );
    return { isCorrect: exactMatch, pointsEarned, pointsPossible };
  }

  return {
    isCorrect: exactMatch,
    pointsEarned: exactMatch ? 1 : 0,
    pointsPossible: 1,
  };
}

module.exports = { calculateScore };
