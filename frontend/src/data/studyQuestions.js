export const clientNeeds = [
  ['MANAGEMENT_OF_CARE', 'Management of Care'],
  ['SAFETY_AND_INFECTION_CONTROL', 'Safety and Infection Control'],
  ['HEALTH_PROMOTION_AND_MAINTENANCE', 'Health Promotion and Maintenance'],
  ['PSYCHOSOCIAL_INTEGRITY', 'Psychosocial Integrity'],
  ['BASIC_CARE_AND_COMFORT', 'Basic Care and Comfort'],
  [
    'PHARMACOLOGICAL_AND_PARENTERAL_THERAPIES',
    'Pharmacological and Parenteral Therapies',
  ],
  ['REDUCTION_OF_RISK_POTENTIAL', 'Reduction of Risk Potential'],
  ['PHYSIOLOGICAL_ADAPTATION', 'Physiological Adaptation'],
];

export const numericQuestionType = 'NUMERIC_FILL_IN';

export const questionTypes = [
  ['MULTIPLE_CHOICE', 'Multiple choice'],
  [numericQuestionType, 'Numeric fill-in-the-blank'],
  ['MULTIPLE_RESPONSE', 'Multiple response'],
  ['EXTENDED_MULTIPLE_RESPONSE', 'NGN extended multiple response'],
  ['DRAG_DROP', 'NGN drag and drop'],
  ['HOT_SPOT', 'NGN enhanced hot spot'],
  ['MATRIX_GRID', 'Matrix grid'],
  ['CLOZE_DROP_DOWN', 'Cloze drop-down'],
  ['CASE_STUDY', 'NGN case study item'],
  ['RATIONALE_PAIRED', 'Rationale paired'],
  ['BOW_TIE', 'Bow tie'],
];

export function answerText(question, answers = []) {
  if (question.questionType === numericQuestionType) {
    if (!answers.length) return '';
    return [answers[0], question.content?.numeric?.unit].filter(Boolean).join(' ');
  }
  return answers.map((id) => question.options.find((option) => option.id === id)?.text)
    .filter(Boolean).join(', ');
}

export function displayTopic(value) {
  if (!value) return 'Mixed Topics';
  return value
    .toLowerCase()
    .split('_')
    .map((word) => word[0].toUpperCase() + word.slice(1))
    .join(' ');
}
