import type { ReactNode } from 'react';

export function PageHead({ title, children, back }: { title: ReactNode; children?: ReactNode; back?: { href: string; label: string } }): ReactNode {
  return (
    <header className="page-head">
      {back && <a className="back" href={back.href}>{back.label}</a>}
      <h1 tabIndex={-1}>{title}</h1>
      {children}
    </header>
  );
}

export function Section({ title, lead, side, children, className }: { title: string; lead?: ReactNode; side?: ReactNode; children: ReactNode; className?: string }): ReactNode {
  return (
    <section className={`section ${className ?? ''}`}>
      <div className="section-head">
        <h2>{title}</h2>
        {side}
        {lead && <p className="lead">{lead}</p>}
      </div>
      {children}
    </section>
  );
}

/** Deretan fakta: nama di atas, nilai di bawah, dipisah garis tipis. */
export function Facts({ items, className }: { items: readonly (readonly [label: string, value: ReactNode])[]; className?: string }): ReactNode {
  return (
    <dl className={`facts ${className ?? ''}`}>
      {items.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}
    </dl>
  );
}

/** Tabel lebar menggulung di dalam wadahnya sendiri, halaman tidak pernah ikut bergeser. */
export function Table({ name, head, children, foot, className }: { name: string; head: ReactNode; children: ReactNode; foot?: ReactNode; className?: string }): ReactNode {
  return (
    <div className="table-wrap">
      <table className={`table ${className ?? ''}`}>
        <caption className="sr-only">{name}</caption>
        <thead><tr>{head}</tr></thead>
        <tbody>{children}</tbody>
        {foot && <tfoot>{foot}</tfoot>}
      </table>
    </div>
  );
}
