import { useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { CornerDownLeft, FileText, Search } from 'lucide-react';
import type { AppApi } from '../App';
import { norm } from '../lib/model';
import { NAV, type ViewName } from './Shell';
import { Monogram } from './ui';

type Item = { key: string; kind: 'person' | 'doc' | 'view'; label: string; sub: string; run: () => void; id?: number };

export function CommandPalette({ api, onView, onClose }: { api: AppApi; onView: (v: ViewName) => void; onClose: () => void }) {
  const { model } = api;
  const [q, setQ] = useState('');
  const [i, setI] = useState(0);
  const list = useRef<HTMLDivElement>(null);

  const items = useMemo<Item[]>(() => {
    const t = norm(q);
    const words = t.split(' ').filter(Boolean);
    const match = (s: string) => words.every(w => s.includes(w));
    const people = model.people
      .filter(p => !t || match(api.searchOf(p.id)))
      .sort((a, b) => (norm(a.full).startsWith(t) ? -1 : 0) - (norm(b.full).startsWith(t) ? -1 : 0) || a.id - b.id)
      .slice(0, t ? 12 : 6)
      .map(p => ({ key: 'p' + p.id, kind: 'person' as const, id: p.id, label: p.full, sub: [api.roleOf(p.id), p.span].filter(Boolean).join(' · '), run: () => api.openPerson(p.id, { reveal: true }) }));
    const docs = t ? model.docs.filter(d => match(norm(d.titre + ' ' + d.detail + ' ' + d.annee))).map((d, n) => ({
      key: 'd' + d.id, kind: 'doc' as const, label: d.titre, sub: d.detail,
      run: () => api.openDoc({ docIds: [d.id], doc: 0, page: 0 }), n,
    })) : [];
    const views = NAV.filter(v => !t || match(norm(v.label))).map(v => ({ key: 'v' + v.id, kind: 'view' as const, label: v.label, sub: 'Aller à la vue', run: () => onView(v.id) }));
    return [...people, ...docs, ...views];
  }, [q, model, api, onView]);

  useEffect(() => setI(0), [q]);
  useEffect(() => { list.current?.querySelector(`[data-i="${i}"]`)?.scrollIntoView({ block: 'nearest' }); }, [i]);

  const run = (it?: Item) => { if (!it) return; onClose(); it.run(); };

  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }}
      className="fixed inset-0 z-50 flex items-start justify-center bg-[oklch(20%_0.02_255/0.35)] p-3 pt-[max(12px,env(safe-area-inset-top))] backdrop-blur-sm lg:pt-[12vh]" onClick={onClose}>
      <motion.div initial={{ y: -12, scale: 0.98 }} animate={{ y: 0, scale: 1 }} exit={{ y: -8, scale: 0.98 }} transition={{ type: 'spring', stiffness: 500, damping: 34 }}
        className="flex max-h-[80dvh] w-full max-w-xl flex-col overflow-hidden rounded-3xl border border-line bg-surface shadow-float" onClick={e => e.stopPropagation()}
        role="dialog" aria-modal aria-label="Recherche">
        <label className="flex items-center gap-3 border-b border-line px-5 py-4">
          <Search className="size-5 text-muted" />
          <input
            autoFocus value={q} onChange={e => setQ(e.target.value)} placeholder="Une personne, un lieu, une année, un acte…"
            className="w-full bg-transparent text-[17px] text-ink outline-none placeholder:text-muted"
            onKeyDown={e => {
              if (e.key === 'ArrowDown') { e.preventDefault(); setI(n => Math.min(items.length - 1, n + 1)); }
              else if (e.key === 'ArrowUp') { e.preventDefault(); setI(n => Math.max(0, n - 1)); }
              else if (e.key === 'Enter') run(items[i]);
              else if (e.key === 'Escape') onClose();
            }}
          />
          <kbd className="hidden rounded-md border border-line px-1.5 py-0.5 text-[10px] text-muted sm:block">Échap</kbd>
        </label>
        <div ref={list} className="overflow-y-auto p-2">
          {!q && <p className="px-3 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-muted">Suggestions</p>}
          {items.map((it, n) => {
            const p = it.id ? model.byId.get(it.id) : null;
            return (
              <button key={it.key} data-i={n} onMouseMove={() => setI(n)} onClick={() => run(it)}
                className={`flex w-full items-center gap-3 rounded-2xl px-3 py-2.5 text-left transition ${n === i ? 'bg-paper-2' : ''}`}>
                {p ? <Monogram p={p} size={36} /> : <span className="grid size-9 place-items-center rounded-full bg-paper-2 text-ink-2"><FileText className="size-4" /></span>}
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[15px] font-medium text-ink">{it.label}</span>
                  <span className="block truncate text-[12.5px] text-muted">{it.sub}</span>
                </span>
                {n === i && <CornerDownLeft className="size-4 text-muted" />}
              </button>
            );
          })}
          {!items.length && <p className="px-3 py-8 text-center text-muted">Aucun résultat</p>}
        </div>
      </motion.div>
    </motion.div>
  );
}
