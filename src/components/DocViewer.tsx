import { useCallback, useEffect, useLayoutEffect, useMemo, useState } from 'react';
import { motion } from 'motion/react';
import { ChevronLeft, ChevronRight, Download, Maximize, Minus, Plus, X } from 'lucide-react';
import { DOC_TYPE } from '../lib/model';
import type { AppApi } from '../App';
import { usePanZoom } from '../lib/usePanZoom';
import { Monogram } from './ui';

export interface ViewerState { docIds: string[]; doc: number; page: number }

export function DocViewer({ api, state, onChange, onClose }: { api: AppApi; state: ViewerState; onChange: (s: ViewerState) => void; onClose: () => void }) {
  const { model, desktop } = api;
  const items = useMemo(() => state.docIds.flatMap((id, di) => {
    const d = model.docs.find(x => x.id === id)!;
    return d.pages.map((pg, pi) => ({ d, di, pi, pg }));
  }), [state.docIds, model]);
  const index = Math.max(0, items.findIndex(it => it.di === state.doc && it.pi === state.page));
  const cur = items[index];
  const [loaded, setLoaded] = useState(false);
  const [chrome, setChrome] = useState(true);

  const close = useCallback(() => { if (history.state?.viewer) history.back(); else onClose(); }, [onClose]);
  const go = useCallback((delta: number) => {
    const n = items[index + delta];
    if (n) onChange({ ...state, doc: n.di, page: n.pi });
  }, [items, index, onChange, state]);

  const pz = usePanZoom<HTMLDivElement, HTMLDivElement>({ min: 0.8, max: 8, doubleTap: 'toggle', onSwipe: d => go(d), inertia: true });
  const fit = useCallback((animate = false) => {
    pz.fit({ left: 0, top: 0, right: cur.pg.w, bottom: cur.pg.h }, { pad: desktop ? 40 : 10, maxK: 10, animate, setFit: true });
  }, [pz, cur, desktop]);

  useLayoutEffect(() => { setLoaded(false); fit(false); }, [cur, fit]);
  useEffect(() => {
    const c = pz.container.current;
    if (!c) return;
    const ro = new ResizeObserver(() => fit(false));
    ro.observe(c);
    return () => ro.disconnect();
  }, [pz, fit]);

  // Précharge les pages voisines pour un passage instantané.
  useEffect(() => {
    for (const d of [-1, 1]) { const n = items[index + d]; if (n) { const i = new Image(); i.src = n.pg.src; } }
  }, [items, index]);

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
      else if (e.key === 'ArrowRight') go(1);
      else if (e.key === 'ArrowLeft') go(-1);
      else if (e.key === '+' || e.key === '=') pz.zoomAt(1.5, undefined, undefined, true);
      else if (e.key === '-') pz.zoomAt(1 / 1.5, undefined, undefined, true);
      else if (e.key === '0') fit(true);
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [go, close, pz, fit]);

  // Bouton retour du téléphone : ferme la visionneuse (une entrée d'historique dédiée).
  useEffect(() => {
    if (!history.state?.viewer) history.pushState({ viewer: true }, '');
    const pop = () => onClose();
    window.addEventListener('popstate', pop);
    return () => window.removeEventListener('popstate', pop);
  }, [onClose]);

  const people = cur.d.people.map(i => model.byId.get(i)!).filter(Boolean);

  return (
    <motion.div
      initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }}
      className="fixed inset-0 z-50 flex flex-col bg-[oklch(13%_0.01_255)] text-white"
      role="dialog" aria-modal aria-label={cur.d.titre}
    >
      <div ref={pz.container} className="viewer absolute inset-0 cursor-grab overflow-hidden" onClick={() => setChrome(c => !c)}>
        <div ref={pz.content} className="absolute left-0 top-0 origin-top-left will-change-transform" style={{ width: cur.pg.w, height: cur.pg.h }}>
          <img src={cur.pg.thumb} alt="" draggable={false} className="absolute inset-0 size-full select-none bg-white object-contain" style={{ filter: loaded ? undefined : 'blur(2px)' }} />
          <img
            key={cur.pg.src}
            src={cur.pg.src}
            alt={cur.d.titre + (cur.d.pages.length > 1 ? `, page ${cur.pi + 1}` : '')}
            draggable={false}
            onLoad={() => setLoaded(true)}
            className="absolute inset-0 size-full select-none object-contain shadow-[0_30px_80px_-20px_rgba(0,0,0,0.8)] transition-opacity duration-300"
            style={{ opacity: loaded ? 1 : 0 }}
          />
        </div>
        {!loaded && <div className="pointer-events-none absolute left-1/2 top-1/2 size-7 -translate-x-1/2 -translate-y-1/2 animate-spin rounded-full border-2 border-white/20 border-t-white" />}
      </div>

      <motion.header animate={{ opacity: chrome ? 1 : 0, y: chrome ? 0 : -12 }} className={`relative z-10 flex items-start gap-3 bg-gradient-to-b from-black/75 to-transparent px-4 pb-10 pt-[max(1rem,env(safe-area-inset-top))] lg:px-6 ${chrome ? '' : 'pointer-events-none'}`}>
        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-white/60">
            {DOC_TYPE[cur.d.type]} · {cur.d.annee}
            {items.length > 1 && <span className="tabular"> · {index + 1}/{items.length}</span>}
          </p>
          <h2 className="mt-1 font-display text-xl font-semibold leading-tight lg:text-2xl">{cur.d.titre}{cur.d.pages.length > 1 ? ` · p. ${cur.pi + 1}` : ''}</h2>
          <p className="mt-0.5 text-sm text-white/70">{cur.d.detail}</p>
        </div>
        <a href={cur.d.original} download onClick={e => e.stopPropagation()} aria-label="Télécharger l’original" title="Télécharger l’original"
          className="grid size-10 shrink-0 place-items-center rounded-full bg-white/10 backdrop-blur transition hover:bg-white/20">
          <Download className="size-[18px]" />
        </a>
        <button onClick={close} aria-label="Fermer" className="grid size-10 shrink-0 place-items-center rounded-full bg-white text-black transition hover:scale-105">
          <X className="size-5" />
        </button>
      </motion.header>

      {items.length > 1 && desktop && (
        <>
          <NavBtn side="left" disabled={index === 0} onClick={() => go(-1)} />
          <NavBtn side="right" disabled={index === items.length - 1} onClick={() => go(1)} />
        </>
      )}

      <motion.footer animate={{ opacity: chrome ? 1 : 0, y: chrome ? 0 : 12 }} className={`relative z-10 mt-auto bg-gradient-to-t from-black/80 to-transparent px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-12 lg:px-6 ${chrome ? '' : 'pointer-events-none'}`}>
        <div className="flex flex-wrap items-end gap-4">
          <div className="flex min-w-0 flex-1 flex-wrap gap-2">
            {people.map(q => (
              <button key={q.id} onClick={() => { onClose(); api.openPerson(q.id, { reveal: true }); }}
                className="flex items-center gap-2 rounded-full bg-white/10 py-1 pl-1 pr-3 text-[13px] backdrop-blur transition hover:bg-white/20">
                <Monogram p={q} size={26} />{q.full}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-1 rounded-full bg-white/10 p-1 backdrop-blur">
            <Tool label="Dézoomer" onClick={() => pz.zoomAt(1 / 1.6, undefined, undefined, true)}><Minus className="size-4" /></Tool>
            <Tool label="Ajuster" onClick={() => fit(true)}><Maximize className="size-4" /></Tool>
            <Tool label="Zoomer" onClick={() => pz.zoomAt(1.6, undefined, undefined, true)}><Plus className="size-4" /></Tool>
          </div>
        </div>
        {items.length > 1 && (
          <div className="no-scrollbar mt-3 flex gap-2 overflow-x-auto">
            {items.map((it, i) => (
              <button key={i} onClick={() => onChange({ ...state, doc: it.di, page: it.pi })} aria-label={it.d.titre}
                className={`relative h-16 shrink-0 overflow-hidden rounded-lg transition ${i === index ? 'ring-2 ring-white' : 'opacity-55 hover:opacity-90'}`}
                style={{ aspectRatio: `${it.pg.w} / ${it.pg.h}` }}>
                <img src={it.pg.thumb} alt="" className="size-full object-cover" />
              </button>
            ))}
          </div>
        )}
        <p className="mt-3 text-center text-[11px] text-white/45">{desktop ? 'Molette ou ⌘ + trackpad pour zoomer · double-clic · ← →' : 'Pincer ou toucher deux fois pour zoomer · balayer pour changer d’acte'}</p>
      </motion.footer>
    </motion.div>
  );
}

function Tool({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
  return <button aria-label={label} title={label} onClick={e => { e.stopPropagation(); onClick(); }} className="grid size-9 place-items-center rounded-full transition hover:bg-white/15 active:scale-90">{children}</button>;
}

function NavBtn({ side, disabled, onClick }: { side: 'left' | 'right'; disabled: boolean; onClick: () => void }) {
  const Icon = side === 'left' ? ChevronLeft : ChevronRight;
  return (
    <button onClick={e => { e.stopPropagation(); onClick(); }} disabled={disabled} aria-label={side === 'left' ? 'Acte précédent' : 'Acte suivant'}
      className={`absolute top-1/2 z-10 grid size-12 -translate-y-1/2 place-items-center rounded-full bg-white/10 backdrop-blur transition hover:bg-white/20 disabled:opacity-0 ${side === 'left' ? 'left-5' : 'right-5'}`}>
      <Icon className="size-6" />
    </button>
  );
}
