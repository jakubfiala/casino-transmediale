import React, { useId } from 'react';
import { formatProbability } from '../../utils/format';
import { Coin } from '../ui/Market';
import type { HTMLAttributes, ReactNode } from 'react';

type Side = 'YES' | 'NO';

interface OutcomePickerProps {
  legend?: ReactNode;
  hideLegend?: boolean;
  value: string | null;
  onChange: (outcome: Side) => void;
  yesLabel: ReactNode;
  noLabel: ReactNode;
  probability?: number | null;
  disabledOutcomes?: string[];
  extra?: Partial<Record<Side, ReactNode>>;
}

// A real change event, or the minimal one the quick-add buttons build.
export interface AmountChange {
  target: { value: string };
}

interface AmountFieldProps {
  label?: ReactNode;
  value: string | number;
  onChange: (event: AmountChange) => void;
  max?: number;
  disabled?: boolean;
  hint?: ReactNode;
  quickAdds?: number[];
  id?: string;
}

interface InlineAlertProps extends HTMLAttributes<HTMLDivElement> {
  tone?: 'error' | 'warning' | 'success' | 'info';
  children?: ReactNode;
}

// Oval keys; the chosen one gets a yellow ring and the other dims.
const KEY = { YES: 'key-yes', NO: 'key-no' };

// Yes/No choice as native radios: arrow keys, labels and screen readers work without extra code.
export const OutcomePicker = ({ legend = 'Outcome', hideLegend = false, value, onChange, yesLabel, noLabel, probability, disabledOutcomes = [], extra = {} }: OutcomePickerProps) => {
  const name = useId();
  const options: Array<{ value: Side; label: ReactNode; p: number | null | undefined }> = [
    { value: 'YES', label: yesLabel, p: probability },
    { value: 'NO', label: noLabel, p: probability == null ? null : 1 - probability },
  ];
  return (
    <fieldset>
      <legend className={hideLegend ? 'sr-only' : 'field-label'}>{legend}</legend>
      <div className='grid grid-cols-2 gap-2.5'>
        {options.map((o) => {
          const checked = value === o.value;
          const disabled = disabledOutcomes.includes(o.value);
          return (
            <label
              key={o.value}
              className={`relative mb-[0.25em] flex min-h-[4rem] min-w-0 cursor-pointer flex-col items-center justify-center px-4 py-2 text-center has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-fg
                ${KEY[o.value]} ${checked ? 'outline outline-[3px] outline-offset-[3px] outline-accent' : value ? 'opacity-50' : ''} ${disabled ? 'cursor-not-allowed opacity-50' : ''}`}
            >
              <input type='radio' name={name} value={o.value} checked={checked} disabled={disabled} onChange={() => onChange(o.value)} className='sr-only' />
              <span className='max-w-full truncate text-body-sm'>{o.label}</span>
              {o.p != null && <span className='font-num text-[1.25rem] leading-none'>{formatProbability(o.p)}</span>}
              {extra[o.value] && <span className='text-caption'>{extra[o.value]}</span>}
            </label>
          );
        })}
      </div>
    </fieldset>
  );
};

export const AmountField = ({ label = 'Amount', value, onChange, max, disabled, hint, quickAdds = [1, 10, 25, 100], id }: AmountFieldProps) => {
  const autoId = useId();
  const inputId = id || autoId;
  const hintId = `${inputId}-hint`;
  const current = Number(value) || 0;
  const chip = 'flex-1 border border-accent-fg py-1.5 text-body-sm tabular-nums text-accent-fg transition-colors hover:bg-accent hover:text-on-accent disabled:opacity-50';
  return (
    <div>
      <label htmlFor={inputId} className='field-label flex items-center justify-between'>
        {label} <span className='font-sans text-body-sm text-fg-muted'>credits</span>
      </label>
      {/* The amount sits in the yellow field, like the mockup's ticket. */}
      <div className='flex items-center gap-2 bg-accent px-4 text-on-accent transition-colors focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-fg'>
        <Coin className='!text-on-accent' />
        <input
          id={inputId}
          type='number'
          inputMode='numeric'
          min={1}
          max={max}
          step={1}
          value={value}
          onChange={onChange}
          disabled={disabled}
          aria-describedby={hint ? hintId : undefined}
          className='h-14 w-full min-w-0 appearance-none bg-transparent text-right font-num text-[2rem] text-on-accent input-bare [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none'
        />
      </div>
      {quickAdds.length > 0 && (
        <div className='mt-2.5 flex gap-1.5'>
          {quickAdds.map((n) => (
            <button
              key={n}
              type='button'
              disabled={disabled}
              onClick={() => onChange({ target: { value: String(max ? Math.min(current + n, max) : current + n) } })}
              className={chip}
            >
              +{n}
            </button>
          ))}
          {// An unset max compares as false.
          max! > 0 && (
            <button type='button' disabled={disabled} onClick={() => onChange({ target: { value: String(max) } })} className={chip}>
              Max
            </button>
          )}
        </div>
      )}
      {hint && (
        <p id={hintId} className='field-hint'>
          {hint}
        </p>
      )}
    </div>
  );
};

export const SummaryRow = ({ label, children, strong = false }: { label: ReactNode; children?: ReactNode; strong?: boolean }) => (
  <div className='flex items-baseline justify-between gap-3'>
    <dt className='label-gothic'>{label}</dt>
    <dd className={`tabular text-right ${strong ? 'font-num text-num-lg text-fg' : 'text-body text-fg-secondary'}`}>{children}</dd>
  </div>
);

export const InlineAlert = ({ tone = 'error', children, ...rest }: InlineAlertProps) => {
  const tones: Record<string, string> = {
    error: 'border-no/40 bg-no-subtle text-fg',
    warning: 'border-warning/40 bg-warning-subtle text-fg',
    success: 'border-yes/40 bg-yes-subtle text-fg',
    info: 'border-info/40 bg-info-subtle text-fg',
  };
  return (
    <div role={tone === 'error' ? 'alert' : 'status'} className={`rounded-md border px-3 py-2.5 text-body-sm ${tones[tone]}`} {...rest}>
      {children}
    </div>
  );
};
