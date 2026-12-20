import { useId } from 'react';

export default function NumericAnswer({ disabled, onChange, question, selected }) {
  const hint = useId();
  const { unit, decimalPlaces } = question.content.numeric;
  const format = decimalPlaces === 0
    ? 'a whole number'
    : `${decimalPlaces} decimal place${decimalPlaces === 1 ? '' : 's'}`;

  return (
    <div className="numeric-answer">
      <label>
        Your answer
        <span className="numeric-answer-entry">
          <input
            aria-describedby={hint}
            autoComplete="off"
            disabled={disabled}
            inputMode="decimal"
            maxLength={32}
            onChange={(event) => onChange(event.target.value ? [event.target.value] : [])}
            type="text"
            value={selected[0] ?? ''}
          />
          {unit && <span>{unit}</span>}
        </span>
      </label>
      <p id={hint}>Round at the end. Record your answer using {format}.</p>
    </div>
  );
}
