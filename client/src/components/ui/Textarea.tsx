import { useId, type Ref, type TextareaHTMLAttributes } from 'react';
import fieldStyles from './Field.module.css';

export interface TextareaProps extends Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, 'id'> {
  label: string;
  error?: string | undefined;
  hint?: string | undefined;
  id?: string | undefined;
  ref?: Ref<HTMLTextAreaElement>;
}

export function Textarea({ label, error, hint, id, ref, className, ...rest }: TextareaProps) {
  const generatedId = useId();
  const textareaId = id ?? generatedId;
  const errorId = `${textareaId}-error`;
  const hintId = `${textareaId}-hint`;
  const describedBy =
    [error ? errorId : null, hint ? hintId : null].filter(Boolean).join(' ') || undefined;

  return (
    <div className={fieldStyles.field}>
      <label htmlFor={textareaId} className={fieldStyles.label}>
        {label}
      </label>
      <textarea
        ref={ref}
        id={textareaId}
        className={[
          fieldStyles.control,
          fieldStyles.textarea,
          error ? fieldStyles.controlError : '',
          className ?? '',
        ]
          .filter(Boolean)
          .join(' ')}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy}
        {...rest}
      />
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
