import { useSyncExternalStore, type ReactNode } from 'react';
import type { Person } from '../lib/model';
import { carnet } from '../lib/carnet';

export function initials(p: Person) {
  const a = p.short.replace(/[^\p{L}]/gu, '')[0] ?? '?';
  const b = p.last ? p.last[0] : '';
  return (a + b).toUpperCase();
}

/** Portrait publié, sinon les initiales. */
export function Monogram({ p, size = 40, ring = false }: { p: Person; size?: number; ring?: boolean }) {
  const portrait = useSyncExternalStore(carnet.subscribe, () => carnet.portraitOf(p.id));
  return (
    <span
      className={`branch-${p.branch} relative inline-grid shrink-0 place-items-center rounded-full font-display font-semibold tracking-tight`}
      style={{
        width: size, height: size, fontSize: size * 0.38,
        background: 'var(--bs)', color: 'var(--b)',
        boxShadow: ring ? '0 0 0 2px var(--surface), 0 0 0 4px var(--b)' : 'inset 0 0 0 1px color-mix(in oklch, var(--b) 30%, transparent)',
      }}
      aria-hidden
    >
      {portrait ? <span className="portrait"><img src={portrait} alt="" decoding="async" draggable={false} /></span> : initials(p)}
    </span>
  );
}

export function Badge({ children, tone = 'muted' }: { children: ReactNode; tone?: 'muted' | 'warn' | 'gold' | 'pat' | 'mat' | 'conj' }) {
  const tones = {
    muted: 'bg-paper-2 text-ink-2',
    warn: 'bg-[color-mix(in_oklch,var(--wine)_12%,transparent)] text-wine',
    gold: 'bg-core-soft text-[color-mix(in_oklch,var(--gold)_80%,var(--ink))]',
    pat: 'bg-pat-soft text-pat',
    mat: 'bg-mat-soft text-mat',
    conj: 'bg-conj-soft text-conj',
  };
  return <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium ${tones[tone]}`}>{children}</span>;
}

export function IconButton({ label, onClick, children, className = '', active = false }: { label: string; onClick?: () => void; children: ReactNode; className?: string; active?: boolean }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      className={`grid size-10 place-items-center rounded-full text-ink-2 transition hover:bg-paper-2 hover:text-ink active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-core ${active ? 'bg-paper-2 text-ink' : ''} ${className}`}
    >
      {children}
    </button>
  );
}

/** Bouton rond d'une pastille de la barre du haut. */
export function Step({ label, onClick, children, disabled }: { label: string; onClick: () => void; children: ReactNode; disabled?: boolean }) {
  return (
    <button aria-label={label} title={label} onClick={onClick} disabled={disabled}
      className="grid size-7 place-items-center rounded-full text-ink-2 transition hover:bg-paper-2 hover:text-ink disabled:opacity-30">
      {children}
    </button>
  );
}

/** Bouton de la barre de zoom. */
export function Ctl({ label, onClick, children, active, disabled }: { label: string; onClick: () => void; children: ReactNode; active?: boolean; disabled?: boolean }) {
  return (
    <button aria-label={label} title={label} onClick={onClick} disabled={disabled}
      className={`grid size-9 place-items-center rounded-full text-ink-2 transition hover:bg-paper-2 hover:text-ink active:scale-90 disabled:opacity-30 ${active ? 'bg-paper-2 text-ink' : ''}`}>
      {children}
    </button>
  );
}

export function SectionTitle({ children, count }: { children: ReactNode; count?: number }) {
  return (
    <h3 className="mb-3 mt-8 flex items-baseline gap-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-muted">
      {children}
      {count != null && <span className="tabular font-normal text-muted/70">{count}</span>}
    </h3>
  );
}
