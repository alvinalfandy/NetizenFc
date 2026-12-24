import type { AnchorHTMLAttributes, ButtonHTMLAttributes, MouseEvent, ReactNode } from 'react';

type Tone = 'plain' | 'primary' | 'danger' | 'quiet';
const cls = (tone: Tone, extra?: string): string => `btn btn-${tone}${extra ? ` ${extra}` : ''}`;

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  tone?: Tone;
  /** Aksi sedang berjalan. Tombol tetap memegang fokus, hanya kliknya diabaikan. */
  busy?: boolean;
}

export function Button({ tone = 'plain', busy = false, className, onClick, children, ...rest }: ButtonProps): ReactNode {
  const click = (e: MouseEvent<HTMLButtonElement>): void => {
    if (busy) e.preventDefault();
    else onClick?.(e);
  };
  return (
    <button type="button" {...rest} onClick={click} aria-disabled={busy || undefined} aria-busy={busy || undefined} className={cls(tone, className)}>
      <span>{children}</span>
    </button>
  );
}

export function LinkButton({ tone = 'plain', className, children, ...rest }: AnchorHTMLAttributes<HTMLAnchorElement> & { tone?: Tone }): ReactNode {
  return (
    <a {...rest} className={cls(tone, className)}>
      <span>{children}</span>
    </a>
  );
}
