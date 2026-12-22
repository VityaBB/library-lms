import { useId, type InputHTMLAttributes, type ReactNode, type Ref } from 'react';
import fieldStyles from './Field.module.css';

export interface InputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'id'> {
  label: string;
  error?: string | undefined;
  hint?: string | undefined;
  id?: string | undefined;
  endAdornment?: ReactNode;
  ref?: Ref<HTMLInputElement>;
}

export function Input({
  label,
  error,
  hint,
  id,
  endAdornment,
  ref,
  className,
  ...rest
}: InputProps) {
  const generatedId = useId();
  const inputId = id ?? generatedId;
  const errorId = `${inputId}-error`;
  const hintId = `${inputId}-hint`;
  const describedBy =
    [error ? errorId : null, hint ? hintId : null].filter(Boolean).join(' ') || undefined;

  const control = (
    <input
      ref={ref}
      id={inputId}
      className={[
        fieldStyles.control,
        endAdornment ? fieldStyles.withAdornment : '',
        error ? fieldStyles.controlError : '',
        className ?? '',
      ]
        .filter(Boolean)
        .join(' ')}
      aria-invalid={error ? true : undefined}
      aria-describedby={describedBy}
      {...rest}
    />
  );

  return (
    <div className={fieldStyles.field}>
      <label htmlFor={inputId} className={fieldStyles.label}>
        {label}
      </label>
      {endAdornment ? (
        <div className={fieldStyles.inputWrap}>
          {control}
          <span className={fieldStyles.adornment}>{endAdornment}</span>
        </div>
      ) : (
        control
      )}
      {hint && !error ? (
        <p id={hintId} className={fieldStyles.hint}>
          {hint}
        </p>
      ) : null}
      {error ? (
        <p id={errorId} className={fieldStyles.error} role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
