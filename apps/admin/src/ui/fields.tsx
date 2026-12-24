import { type CSSProperties, type HTMLAttributes, type ReactNode, useId, useState } from 'react';

interface Common {
  label: string;
  hint?: ReactNode;
  disabled?: boolean;
}

function Wrap({ id, label, hint, children, className }: { id: string; label: string; hint?: ReactNode; children: ReactNode; className?: string }): ReactNode {
  return (
    <div className={`field ${className ?? ''}`}>
      <label htmlFor={id}>{label}</label>
      {children}
      {hint && <p id={`${id}-h`} className="hint">{hint}</p>}
    </div>
  );
}

interface TextProps extends Common {
  value: string;
  onChange: (v: string) => void;
  type?: 'text' | 'search' | 'password';
  maxLength?: number;
  placeholder?: string;
  autoComplete?: string;
  inputMode?: HTMLAttributes<HTMLInputElement>['inputMode'];
  required?: boolean;
  /** Lebarkan kolom di dalam baris formulir. */
  grow?: boolean;
}

export function TextField({ label, hint, value, onChange, type = 'text', autoComplete = 'off', grow, ...rest }: TextProps): ReactNode {
  const id = useId();
  return (
    <Wrap id={id} label={label} hint={hint} {...(grow ? { className: 'grow' } : {})}>
      <input id={id} type={type} value={value} onChange={(e) => onChange(e.target.value)} autoComplete={autoComplete} spellCheck={false} aria-describedby={hint ? `${id}-h` : undefined} {...rest} />
    </Wrap>
  );
}

export interface Option<T extends string> {
  value: T;
  label: string;
}

export function SelectField<T extends string>({ label, hint, value, options, onChange, disabled }: Common & { value: T; options: readonly Option<T>[]; onChange: (v: T) => void }): ReactNode {
  const id = useId();
  return (
    <Wrap id={id} label={label} hint={hint}>
      <select id={id} value={value} disabled={disabled} onChange={(e) => onChange(e.target.value as T)} aria-describedby={hint ? `${id}-h` : undefined}>
        {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    </Wrap>
  );
}

/** Isian angka. Teks yang belum sah dibiarkan selama diketik, lalu dirapikan ketika fokus pindah. */
export function NumberInput({ id, value, min, max, step, onChange, describedBy, label }: { id?: string; value: number; min: number; max: number; step: number; onChange: (v: number) => void; describedBy?: string; label?: string }): ReactNode {
  const [text, setText] = useState<string | null>(null);
  const commit = (raw: string): void => {
    const n = Number(raw);
    if (raw.trim() !== '' && Number.isFinite(n)) onChange(Math.min(max, Math.max(min, n)));
  };
  return (
    <input
      id={id} type="number" min={min} max={max} step={step} value={text ?? String(value)} aria-describedby={describedBy} aria-label={label}
      onChange={(e) => {
        setText(e.target.value);
        commit(e.target.value);
      }}
      onBlur={() => setText(null)}
    />
  );
}

export function NumberField({ label, hint, ...rest }: Common & { value: number; min: number; max: number; step: number; onChange: (v: number) => void }): ReactNode {
  const id = useId();
  return (
    <Wrap id={id} label={label} hint={hint}>
      <NumberInput id={id} {...rest} {...(hint ? { describedBy: `${id}-h` } : {})} />
    </Wrap>
  );
}

export function RangeField({ label, hint, value, min, max, step, onChange, unit }: Common & { value: number; min: number; max: number; step: number; onChange: (v: number) => void; unit: string }): ReactNode {
  const id = useId();
  return (
    <Wrap id={id} label={label} hint={hint} className="field-range">
      <input
        id={id} type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} aria-valuetext={`${value} ${unit}`}
        aria-describedby={hint ? `${id}-h` : undefined} style={{ '--at': `${((value - min) / (max - min)) * 100}%` } as CSSProperties}
      />
      <span className="range-value">
        <NumberInput value={value} min={min} max={max} step={step} onChange={onChange} label={`${label}, ketik angka`} />
        <span>{unit}</span>
      </span>
    </Wrap>
  );
}

export function CheckField({ label, hint, checked, onChange, disabled }: Common & { checked: boolean; onChange: (v: boolean) => void }): ReactNode {
  const id = useId();
  return (
    <div className="check">
      <input id={id} type="checkbox" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} aria-describedby={hint ? `${id}-h` : undefined} />
      <label htmlFor={id}>{label}</label>
      {hint && <p id={`${id}-h`} className="hint">{hint}</p>}
    </div>
  );
}

/** Pilihan tunggal berderet. Memakai radio asli supaya tombol panah papan ketik langsung bekerja. */
export function Segmented<T extends string>({ label, value, options, onChange, disabled, showLabel = false, columns, hint }: Common & { value: T; options: readonly Option<T>[]; onChange: (v: T) => void; showLabel?: boolean; columns?: number }): ReactNode {
  const name = useId();
  return (
    <fieldset className="seg" disabled={disabled}>
      <legend className={showLabel ? '' : 'sr-only'}>{label}</legend>
      <div className="seg-row" style={columns ? { display: 'grid', gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` } : undefined}>
        {options.map((o) => (
          <label key={o.value}>
            <input type="radio" name={name} value={o.value} checked={o.value === value} onChange={() => onChange(o.value)} />
            <span>{o.label}</span>
          </label>
        ))}
      </div>
      {hint && <p className="hint">{hint}</p>}
    </fieldset>
  );
}
