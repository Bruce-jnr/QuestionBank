const numericQuestionType = 'NUMERIC_FILL_IN';

function parseNumericAnswer(value) {
  if (typeof value !== 'string' || value.length > 32) return null;
  const match = /^(-?)([0-9]+)(?:\.([0-9]+))?$/.exec(value.trim());
  if (!match) return null;
  const [, sign, whole, fraction = ''] = match;
  const normalizedWhole = whole.replace(/^0+(?=\d)/, '');
  const negative = sign && /[1-9]/.test(normalizedWhole + fraction);
  return {
    value: (negative ? '-' : '') + normalizedWhole + (fraction ? '.' + fraction : ''),
    decimalPlaces: fraction.length,
  };
}

function validNumericSubmission(selected) {
  return Array.isArray(selected) && selected.length === 1 && parseNumericAnswer(selected[0]) !== null;
}

module.exports = { numericQuestionType, parseNumericAnswer, validNumericSubmission };
