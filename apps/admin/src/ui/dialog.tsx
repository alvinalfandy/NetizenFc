import { type MouseEvent, type ReactNode, useEffect, useId, useRef, useState } from 'react';
import { Button } from './button.tsx';

/** Dialog bawaan browser: fokus terkunci di dalam dan tombol Esc menutup tanpa kode tambahan. */
export function Dialog({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }): ReactNode {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    const d = ref.current!;
    d.showModal();
    return () => d.close();
  }, []);
  const outside = (e: MouseEvent): void => {
    if (e.target === ref.current) onClose();
  };
  return (
    <dialog
      ref={ref} className="dialog" aria-labelledby={id} onMouseDown={outside}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClose={() => {
        // Chrome menutup paksa pada Esc kedua tanpa peristiwa cancel.
        if (!ref.current?.open) onClose();
      }}
    >
      <div className="dialog-box">
        <h2 id={id}>{title}</h2>
        {children}
      </div>
    </dialog>
  );
}

export interface ConfirmProps {
  title: string;
  children: ReactNode;
  action: string;
  danger?: boolean;
  /** true menutup dialog. */
  onConfirm: () => Promise<boolean>;
  onClose: () => void;
  extra?: ReactNode;
}

export function Confirm({ title, children, action, danger = false, onConfirm, onClose, extra }: ConfirmProps): ReactNode {
  const [busy, setBusy] = useState(false);
  const confirm = async (): Promise<void> => {
    setBusy(true);
    const done = await onConfirm();
    setBusy(false);
    if (done) onClose();
  };
  return (
    <Dialog title={title} onClose={onClose}>
      <div className="dialog-text">{children}</div>
      <div className="actions">
        <Button tone={danger ? 'danger' : 'primary'} busy={busy} onClick={() => void confirm()}>{action}</Button>
        <Button onClick={onClose}>Batal</Button>
        {extra}
      </div>
    </Dialog>
  );
}
