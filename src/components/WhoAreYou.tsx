import { useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { Check, Eye, LogOut, Search, X } from 'lucide-react';
import { households } from '../lib/identity';
import { roleFor } from '../lib/kinship';
import { norm, type Model, type Person } from '../lib/model';
import { Monogram } from './ui';

/** « Époux de Claire » aide à se reconnaître ; sinon l'année de naissance. */
const hint = (m: Model, p: Person) => { const role = roleFor(m, null, p); return /^(Ex-é|É|Compagn)/.test(role) ? role : p.span; };

/** Choix de la personne, gardé sur l'appareil. Ce n'est pas une preuve d'identité : écrire demande un compte (Comptes.tsx). */
export function WhoAreYou({ model, me, onChoose, onCancel }: { model: Model; me: number | null; onChoose: (id: number | null) => void; onCancel?: () => void }) {
  const [q, setQ] = useState('');
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => { box.current?.focus(); }, []);
  const all = useMemo(() => households(model), [model]);
  const shown = useMemo(() => {
    const words = norm(q).split(' ').filter(Boolean);
    return all.map(h => ({ ...h, people: h.people.filter(p => words.every(w => p.search.includes(w))) })).filter(h => h.people.length);
  }, [all, q]);

  return (
    <motion.div ref={box} tabIndex={-1} role="dialog" aria-modal aria-labelledby="qui" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
      onKeyDown={e => { if (e.key === 'Escape') onCancel?.(); }}
      className="grain fixed inset-0 z-50 flex flex-col bg-paper outline-none">
      <div className="min-h-0 flex-1 overflow-y-auto pt-[env(safe-area-inset-top)]">
        <div className="mx-auto max-w-4xl px-4 pb-10 pt-8 sm:px-8 lg:pt-14">
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="mb-1 flex flex-wrap items-center gap-x-3 font-display text-lg italic text-ink-2">
                {model.name}
                <a href="/__deconnexion" className="flex min-h-11 items-center gap-1.5 font-sans text-[13px] not-italic text-muted underline-offset-4 transition hover:text-ink hover:underline">
                  <LogOut className="size-3.5" />Quitter le site
                </a>
              </p>
              <h1 id="qui" className="font-display text-4xl font-semibold tracking-tight text-ink lg:text-5xl">Qui êtes-vous ?</h1>
              <p className="mt-2 text-[15px] text-ink-2">L’arbre s’ouvrira à votre place et parlera de votre famille.</p>
            </div>
            {onCancel && <button onClick={onCancel} aria-label="Fermer" className="grid size-11 shrink-0 place-items-center rounded-full text-muted transition hover:bg-paper-2 hover:text-ink"><X className="size-5" /></button>}
          </div>
          <label className="mt-6 flex items-center gap-3 rounded-2xl border border-line bg-surface px-4 py-3 shadow-card focus-within:border-line-2">
            <Search className="size-5 text-muted" />
            <input value={q} onChange={e => setQ(e.target.value)} placeholder="Chercher votre prénom" aria-label="Chercher votre prénom" autoComplete="off"
              className="w-full bg-transparent text-[16px] text-ink outline-none placeholder:text-muted" />
          </label>
          {shown.map(h => (
            <section key={h.title} className="mt-7">
              <h2 className="mb-2.5 font-display text-lg font-semibold italic text-ink-2">{h.title}</h2>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
                {h.people.map(p => (
                  <button key={p.id} data-choix={p.id} onClick={() => onChoose(p.id)} aria-pressed={p.id === me}
                    className={`branch-${p.branch} relative flex min-h-[64px] items-center gap-3 rounded-2xl border bg-surface p-2.5 text-left shadow-card outline-none transition hover:-translate-y-0.5 hover:shadow-float focus-visible:ring-2 focus-visible:ring-core active:scale-[0.98] ${p.id === me ? 'border-transparent ring-2 ring-[var(--b)]' : 'border-line'}`}>
                    <Monogram p={p} size={40} />
                    <span className="min-w-0 flex-1">
                      <span className="block text-[15px] font-medium leading-tight text-ink">{p.short}</span>
                      <span className="tabular mt-0.5 block text-[12px] leading-tight text-muted">{hint(model, p)}</span>
                    </span>
                    {p.id === me && <Check className="size-4 shrink-0 text-gold" />}
                  </button>
                ))}
              </div>
            </section>
          ))}
          {!shown.length && <p className="mt-12 text-center text-muted">Aucun prénom ne correspond. Vous pouvez entrer sans choisir.</p>}
        </div>
      </div>
      <div className="shrink-0 border-t border-line bg-paper/90 pb-[max(12px,env(safe-area-inset-bottom))] pt-3">
        <div className="mx-auto flex max-w-4xl flex-wrap px-4 sm:px-8 items-center justify-between gap-x-6 gap-y-2">
          <p className="text-[12.5px] text-muted">Vous pourrez en changer. Écrire demande un compte.</p>
          <button onClick={() => onChoose(null)} className="flex min-h-11 items-center gap-2 rounded-full border border-line bg-surface px-4 text-sm font-medium text-ink shadow-card transition hover:border-line-2 active:scale-95">
            <Eye className="size-4 text-muted" />Je regarde seulement
          </button>
        </div>
      </div>
    </motion.div>
  );
}
