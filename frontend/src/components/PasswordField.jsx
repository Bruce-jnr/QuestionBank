import { useId, useState } from 'react';
import ActionIcon from './ActionIcon';

export default function PasswordField({ label = 'Password', ...inputProps }) {
  const inputId = useId();
  const [visible, setVisible] = useState(false);
  const fieldName = label.toLowerCase();

  return (
    <div className="password-field">
      <label htmlFor={inputId}>{label}</label>
      <div className="password-field-control">
        <input
          {...inputProps}
          autoCapitalize="none"
          autoCorrect="off"
          id={inputId}
          spellCheck={false}
          type={visible ? 'text' : 'password'}
        />
        <button
          aria-controls={inputId}
          aria-label={`${visible ? 'Hide' : 'Show'} ${fieldName}`}
          className="password-visibility-toggle"
          disabled={inputProps.disabled}
          onClick={() => setVisible((current) => !current)}
          type="button"
        >
          <ActionIcon name={visible ? 'eye-off' : 'eye'} size={20} />
        </button>
      </div>
    </div>
  );
}
