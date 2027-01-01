import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ChevronsDownUp, ChevronsUpDown, Crosshair, Info, Maximize2, Minus, Paperclip, Plus, X } from 'lucide-react';
import type { AppApi } from '../App';
import type { Model, Person } from '../lib/model';
import { CARD_H, CARD_W, FOLD_GAP, ROW_H, boundsOf, geometry, px, py, type LineStyle } from '../lib/treeGeometry';
import { ROOT, genLabel } from '../lib/tree';
import { branchLabels, branchShort } from '../lib/kinship';
import { branchAbove, hiddenBy, reveal, toggleBranch } from '../lib/branches';
import { usePanZoom } from '../lib/usePanZoom';
import { AddPoints, CardForm, canAdd, type Where } from './AddCard';
import { ConstellationView } from './ConstellationView';
import { FanView } from './FanView';
import { ModeSwitch, saveMode, savedMode, type Mode } from './ModeSwitch';
import { Ctl, Monogram, Step } from './ui';

type Filter = 'all' | 'pat' | 'mat' | 'conj' | 'core';
const FILTERS: Filter[] = ['all', 'pat', 'mat', 'conj', 'core'];

/** Une branche se regarde toujours avec la famille proche, qui la relie au reste. */
function membersOf(m: Model, f: Filter): Set<number> | null {
  return f === 'all' ? null : new Set(m.people.filter(p => p.pos && (p.branch === f || p.branch === 'core')).map(p => p.id));
}

const STROKE: Record<LineStyle, { stroke: string; dash?: string; width: number }> = {
  filiation: { stroke: 'var(--wire)', width: 1.8 },
  union: { stroke: 'color-mix(in oklch, var(--gold) 70%, var(--wire))', width: 1.8 },
  adoption: { stroke: 'var(--wine)', dash: '7 6', width: 1.8 },
  hypothese: { stroke: 'var(--wire)', dash: '1 7', width: 2.4 },
};

/** Couple non marié : un cœur à la place des alliances. */
const HEART = 'M0 5.6C-3.6 2.8 -6 .6 -6 -2A3.1 3.1 0 0 1 0 -3.2A3.1 3.1 0 0 1 6 -2C6 .6 3.6 2.8 0 5.6Z';

/** Branches réduites, gardées le temps de la session (changement d'onglet, rechargement). */
const FOLD_KEY = 'arbre:branches-reduites';
function savedFolds(m: Model): number[] {
  try {
    const v = JSON.parse(sessionStorage.getItem(FOLD_KEY) ?? '[]');
    return Array.isArray(v) ? v.filter(i => m.byId.get(i)?.pos) : [];
  } catch { return []; }
}

/** L'arbre en cartes, l'éventail des ancêtres ou la constellation ; le choix reste sur l'appareil. */
export function TreeView({ api }: { api: AppApi }) {
  const [mode, setMode] = useState<Mode<'arbre'>>(() => savedMode('arbre'));
  const change = (m: Mode<'arbre'>) => { saveMode(m, 'arbre'); setMode(m); };
  const View = mode === 'eventail' ? FanView : mode === 'constellation' ? ConstellationView : Tree;
  return (
    <AnimatePresence initial={false} mode="wait">
      <motion.div key={mode} className="absolute inset-0" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.18 }}>
        <View api={api} modes={<ModeSwitch page="arbre" mode={mode} onMode={change} />} />
      </motion.div>
    </AnimatePresence>
  );
}

function Tree({ api, modes }: { api: AppApi; modes: React.ReactNode }) {
  const { model, selected, desktop, center } = api;
  const filters = FILTERS.filter(f => f === 'all' || model.people.some(p => p.pos && p.branch === f));
  const [folded, setFolded] = useState(() => {
    const shown = selected ?? center, saved = savedFolds(model);
    return shown ? reveal(model, saved, shown) : saved;
  });
  const hidden = useMemo(() => hiddenBy(model, folded), [model, folded]);
  const geo = useMemo(() => geometry(model, hidden), [model, hidden]);
  useEffect(() => {
    try { sessionStorage.setItem(FOLD_KEY, JSON.stringify(folded)); } catch { /* stockage indisponible */ }
  }, [folded]);
  // Une fiche ouverte depuis la recherche ou un lien n'est jamais masquée.
  useEffect(() => {
    const shown = selected ?? center;
    if (shown) setFolded(f => reveal(model, f, shown));
  }, [model, selected, center, api.focusTick, api.centerTick]);
  const [filter, setFilter] = useState<Filter>('all');
  // Centrage : autant de générations au-dessus qu'en dessous de la personne.
  const [span, setSpan] = useState(desktop ? 2 : 1);
  const [legend, setLegend] = useState(false);
  const [adding, setAdding] = useState<{ id: number; where: Where } | null>(null);
  const rail = useRef<HTMLDivElement>(null);
  const pct = useRef<HTMLSpanElement>(null);
  const pz = usePZ(rail, pct);
  const placed = useMemo(() => model.people.filter(p => p.pos), [model]);

  const labels = branchLabels(model, api.me);
  const filterLabel = (f: Filter) => (f === 'all' ? (desktop ? 'Tout l’arbre' : 'Tout') : desktop ? labels[f] : branchShort(model, api.me, f));
  const visible = (ids: Iterable<number>) => [...ids].filter(i => !hidden.has(i));
  const press = useBranchPress(id => setFolded(f => toggleBranch(model, f, id)));

  const placedId = (id: number | null) => (id && model.byId.get(id)?.pos ? id : null);
  /** Soi, à défaut la personne n° 1. */
  const home = placedId(api.me) ?? ROOT;

  const members = useMemo(() => membersOf(model, filter), [model, filter]);
  const lineage = useMemo(() => (selected && model.byId.get(selected)?.pos ? model.lineage(selected) : null), [model, selected]);

  // Cadrage initial : tout l'arbre, ou la personne demandée dans l'URL.
  const first = useRef(true);
  useLayoutEffect(() => {
    pz.fit(geo.bounds, { animate: false, setFit: true, maxK: 1 });
    // Sur petit écran, l'arbre entier serait illisible : on part de soi, à défaut de la personne n° 1 (ou de la fiche demandée).
    if (selected) focus(selected, false);
    else if (center) centerView(center, false);
    else if (!desktop && pz.view.current.k < 0.5) focus(home, false, 0.62, 0.42);
    first.current = false;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Rotation d'écran, redimensionnement : on recadre.
  useEffect(() => {
    const c = pz.container.current;
    if (!c) return;
    let size = c.clientWidth + 'x' + c.clientHeight;
    const obs = new ResizeObserver(() => {
      const s = c.clientWidth + 'x' + c.clientHeight;
      if (s === size) return;
      size = s;
      pz.fit(geo.bounds, { animate: false, setFit: true, maxK: 1 });
      if (center && !selected) centerView(center, false);
      else if (members) pz.fit(boundsOf(model, visible(members)) ?? geo.bounds, { animate: false, maxK: 1 });
    });
    obs.observe(c);
    return () => obs.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pz, geo.bounds, members, model, center, selected, span]);

  /** Place la personne au milieu exact, avec `span` générations visibles de chaque côté. */
  function centerView(id: number, animate = true) {
    const p = model.byId.get(id)?.pos, c = pz.container.current;
    if (!p || !c || !c.clientHeight) return;
    const margin = desktop ? 68 : 58; // barre de filtres en haut, commandes en bas
    const k = Math.min((c.clientHeight / 2 - margin) / (span * ROW_H + CARD_H / 2), 1.15);
    const t = { k, x: c.clientWidth / 2 - px(p.x) * k, y: c.clientHeight / 2 - py(p.row) * k };
    if (animate) pz.animateTo(t, 700); else { pz.view.current = t; pz.apply(); }
  }
  useEffect(() => {
    if (first.current || !center || selected) return;
    setFilter('all');
    centerView(center);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [center, api.centerTick, span, selected]);

  function focus(id: number, animate = true, minK = desktop ? 0.85 : 0.72, yRatio = desktop ? 0.5 : 0.27) {
    const p = model.byId.get(id)?.pos, c = pz.container.current;
    if (!p || !c) return;
    const k = Math.max(pz.view.current.k, minK);
    const cx = desktop ? (c.clientWidth - 470) / 2 : c.clientWidth / 2;
    const cy = c.clientHeight * yRatio;
    const t = { k, x: cx - px(p.x) * k, y: cy - py(p.row) * k };
    if (animate) pz.animateTo(t, 600); else { pz.view.current = t; pz.apply(); }
  }

  // Centre la fiche choisie depuis la recherche, une liste ou un lien.
  useEffect(() => { if (!first.current && selected) focus(selected); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [api.focusTick]);
  useEffect(() => {
    if (first.current || !selected) return;
    const p = model.byId.get(selected)?.pos, c = pz.container.current;
    if (!p || !c) return;
    const v = pz.view.current, sx = px(p.x) * v.k + v.x, sy = py(p.row) * v.k + v.y;
    const right = desktop ? c.clientWidth - 470 : c.clientWidth, bottom = desktop ? c.clientHeight : c.clientHeight * 0.45;
    if (sx < 60 || sx > right - 60 || sy < 50 || sy > bottom - 40) focus(selected);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected]);

  const choose = (f: Filter) => {
    if (center) api.centerOn(null);
    setFilter(f);
    const ids = membersOf(model, f);
    pz.fit((ids && boundsOf(model, visible(ids))) ?? geo.bounds, { maxK: 1, pad: desktop ? 48 : 20 });
  };

  const dimPerson = (id: number) => (members ? !members.has(id) : lineage ? !lineage.has(id) : false);
  const wireState = (ids: number[]) => {
    if (members) return ids.every(i => members.has(i)) ? '' : 'dim';
    if (lineage) {
      const inL = ids.filter(i => lineage.has(i)).length;
      return inL >= 2 ? 'lit' : 'dim';
    }
    return '';
  };

  return (
    <div className="absolute inset-0 overflow-hidden">
      <div ref={pz.container} {...press} className="canvas absolute inset-0 select-none" role="application" aria-label="Arbre familial : glisser pour se déplacer, pincer ou molette pour zoomer">
        <div ref={pz.content} className="absolute left-0 top-0 origin-top-left will-change-transform">
          <svg className="absolute left-0 top-0 overflow-visible" width="1" height="1" aria-hidden>
            {geo.wires.map((w, i) => {
              const s = STROKE[w.style], st = wireState(w.ids);
              return <path key={i} className="wire" d={w.d} fill="none" stroke={s.stroke} strokeWidth={s.width} strokeDasharray={s.dash}
                strokeLinecap="round" strokeLinejoin="round" data-dim={st === 'dim' || undefined} data-lit={st === 'lit' && w.style !== 'adoption' ? '' : undefined} />;
            })}
            {geo.rings.map((r, i) => {
              const st = wireState(r.ids);
              return (
                <g key={i} transform={`translate(${r.x} ${r.y})`} className="wire" data-dim={st === 'dim' || undefined}>
                  <title>{r.title}{r.year ? ' · ' + r.year : ''}</title>
                  {r.side ? (
                    <>
                      {r.year && <text y={-11} textAnchor="middle" fontSize="11" fontWeight="600" fill="var(--gold)" className="tabular">{r.year}</text>}
                      <circle cx={-3.6} r={5} fill="var(--paper)" stroke="var(--gold)" strokeWidth={1.8} />
                      <circle cx={3.6} r={5} fill="none" stroke="var(--gold)" strokeWidth={1.8} />
                    </>
                  ) : (
                    <>
                      <rect x={r.year ? -30 : -15} y={-10} width={r.year ? 60 + (r.year.length - 4) * 6 : 30} height={20} rx={10} fill="var(--surface)" stroke="color-mix(in oklch, var(--gold) 45%, transparent)" />
                      <g transform={`translate(${r.year ? -14 : 0} 0)`} fill="none" stroke="var(--gold)" strokeWidth={1.7}>
                        {r.libre ? <path d={HEART} strokeLinejoin="round" /> : <><circle cx={-3.4} r={4.6} /><circle cx={3.4} r={4.6} /></>}
                      </g>
                      {r.year && <text x={10 + (r.year.length - 4) * 3} y={4} textAnchor="middle" fontSize="11.5" fontWeight="650" fill="var(--ink-2)" className="tabular">{r.year}</text>}
                    </>
                  )}
                </g>
              );
            })}
          </svg>
          {placed.map(p => (
            <Card key={p.id} p={p} me={p.id === api.me} selected={p.id === (selected ?? center)} dim={dimPerson(p.id)} hidden={hidden.has(p.id)} onOpen={api.openPerson} />
          ))}
          {folded.filter(id => !hidden.has(id)).map(id => (
            <FoldPill key={id} p={model.byId.get(id)!} count={branchAbove(model, id).size} onOpen={() => setFolded(f => f.filter(i => i !== id))} />
          ))}
          {canAdd(api) && <AddPoints model={api.model} container={pz.container} onAdd={(id, where) => setAdding({ id, where })} />}
        </div>
      </div>

      {/* Repères de génération */}
      <div ref={rail} className="pointer-events-none absolute inset-y-0 left-0 w-14 lg:w-16" aria-hidden>
        {geo.rows.map(r => (
          <div key={r} data-row={r} className="absolute left-0 flex -translate-y-1/2 items-center gap-1.5 pl-1.5 lg:pl-3">
            <span className="rounded-full bg-paper/85 px-1.5 font-display text-[14px] font-semibold italic text-ink-2 backdrop-blur-sm lg:bg-transparent lg:text-lg lg:backdrop-blur-none">{genLabel(r)}</span>
            <span className="hidden h-px w-4 bg-line-2 lg:block" />
          </div>
        ))}
      </div>

      {/* Filtres de branche */}
      <div className="no-scrollbar absolute left-0 right-0 top-0 flex gap-2 overflow-x-auto px-3 py-3 lg:left-16 lg:right-auto lg:px-2">
        {modes}
        {center && (
          <div className="flex shrink-0 items-center gap-1 rounded-full border border-[color-mix(in_oklch,var(--gold)_50%,transparent)] bg-core-soft py-0.5 pl-3.5 pr-1 text-[13px] font-medium text-ink shadow-card">
            <button onClick={() => api.centerOn(center)} title="Recentrer">Centré sur {model.byId.get(center)!.short}</button>
            <span className="mx-1 h-4 w-px bg-line-2" />
            <Step label="Une génération de moins de chaque côté" disabled={span <= 1} onClick={() => setSpan(s => s - 1)}><Minus className="size-3.5" /></Step>
            <span className="tabular text-xs text-ink-2" title="Générations visibles au-dessus et en dessous">± {span} gén.</span>
            <Step label="Une génération de plus de chaque côté" disabled={span >= geo.rows.length - 1} onClick={() => setSpan(s => s + 1)}><Plus className="size-3.5" /></Step>
            <Step label="Quitter le centrage" onClick={() => choose('all')}><X className="size-3.5" /></Step>
          </div>
        )}
        {folded.length > 0 && (
          <button onClick={() => setFolded([])} className="flex shrink-0 items-center gap-1.5 rounded-full border border-[color-mix(in_oklch,var(--gold)_50%,transparent)] bg-core-soft px-3 py-1.5 text-[13px] font-medium text-ink shadow-card">
            <ChevronsUpDown className="size-3.5" />Tout déplier<span className="tabular text-xs text-ink-2">{hidden.size} masqué{hidden.size > 1 ? 's' : ''}</span>
          </button>
        )}
        {filters.map(f => (
          <button key={f} onClick={() => choose(f)} aria-pressed={!center && filter === f}
            className={`shrink-0 rounded-full border px-3.5 py-1.5 text-[13px] font-medium shadow-card backdrop-blur transition ${!center && filter === f ? 'border-ink bg-ink text-paper' : 'border-line bg-surface/85 text-ink-2 hover:text-ink'}`}>
            {filterLabel(f)}
          </button>
        ))}
        {lineage && !members && selected && (
          <button onClick={api.closePerson} className="flex shrink-0 items-center gap-1.5 rounded-full border border-[color-mix(in_oklch,var(--gold)_50%,transparent)] bg-core-soft px-3 py-1.5 text-[13px] font-medium text-ink shadow-card">
            Lignée de {model.byId.get(selected)!.short}<X className="size-3.5" />
          </button>
        )}
      </div>

      {/* Commandes de zoom */}
      <div className={`absolute flex items-center gap-0.5 rounded-full border border-line bg-surface/90 p-1 shadow-float backdrop-blur ${desktop ? 'bottom-5 left-1/2 -translate-x-1/2' : 'bottom-3 right-3'}`}>
        <Ctl label="Dézoomer" onClick={() => pz.zoomAt(1 / 1.3, undefined, undefined, true)}><Minus className="size-4" /></Ctl>
        <span ref={pct} className="tabular hidden w-12 text-center text-xs font-medium text-ink-2 sm:block">100 %</span>
        <Ctl label="Zoomer" onClick={() => pz.zoomAt(1.3, undefined, undefined, true)}><Plus className="size-4" /></Ctl>
        <span className="mx-0.5 h-5 w-px bg-line" />
        <Ctl label="Tout afficher" onClick={() => choose(filter)}><Maximize2 className="size-4" /></Ctl>
        <Ctl label={`Centrer sur ${model.byId.get(placedId(selected) ?? center ?? home)!.short}`} onClick={() => api.centerOn(placedId(selected) ?? center ?? home)}><Crosshair className="size-4" /></Ctl>
        <Ctl label="Légende" onClick={() => setLegend(l => !l)} active={legend}><Info className="size-4" /></Ctl>
      </div>
      {adding && <CardForm api={api} id={adding.id} where={adding.where} onClose={() => setAdding(null)} />}
      {legend && <Legend api={api} onClose={() => setLegend(false)} />}
    </div>
  );
}

/** Clic droit sur une carte (ou appui long au doigt) : réduit ou rouvre la branche au-dessus. */
function useBranchPress(toggle: (id: number) => void) {
  const timer = useRef(0), from = useRef({ x: 0, y: 0 }), fired = useRef(false);
  useEffect(() => () => clearTimeout(timer.current), []);
  const cardId = (e: React.SyntheticEvent) => {
    const el = (e.target as HTMLElement).closest<HTMLElement>('.person[data-id]');
    return el ? +el.dataset.id! : null;
  };
  const cancel = () => clearTimeout(timer.current);
  return {
    onContextMenu: (e: React.MouseEvent) => {
      const id = cardId(e);
      if (!id) return;
      e.preventDefault();
      // Au doigt, l'appui long ci-dessous s'en charge déjà.
      if ((e.nativeEvent as PointerEvent).pointerType !== 'touch') toggle(id);
    },
    onPointerDown: (e: React.PointerEvent) => {
      cancel();
      fired.current = false;
      const id = cardId(e);
      if (e.pointerType !== 'touch' || !e.isPrimary || !id) return;
      from.current = { x: e.clientX, y: e.clientY };
      timer.current = window.setTimeout(() => { fired.current = true; toggle(id); }, 480);
    },
    onPointerMove: (e: React.PointerEvent) => { if (Math.hypot(e.clientX - from.current.x, e.clientY - from.current.y) > 8) cancel(); },
    onPointerUp: cancel,
    onPointerCancel: cancel,
    // Le relâchement qui suit un appui long n'ouvre pas la fiche.
    onClickCapture: (e: React.MouseEvent) => { if (fired.current) { fired.current = false; e.stopPropagation(); } },
  };
}

/** Pastille posée au-dessus d'une carte dont la branche ascendante est réduite. */
function FoldPill({ p, count, onOpen }: { p: Person; count: number; onOpen: () => void }) {
  const label = `Déplier ${count} fiche${count > 1 ? 's' : ''} au-dessus de ${p.full}`;
  return (
    <div className={`fold branch-${p.branch} absolute flex flex-col items-center`} style={{ left: px(p.pos!.x), top: py(p.pos!.row) - CARD_H / 2 - FOLD_GAP - 13, height: FOLD_GAP + 13 }}>
      <button onClick={onOpen} aria-label={label} title={label}
        className="tabular flex h-[26px] shrink-0 items-center gap-1 rounded-full border bg-surface px-2.5 text-[12px] font-semibold text-ink shadow-card outline-none transition hover:bg-paper-2 focus-visible:ring-2 focus-visible:ring-core" style={{ borderColor: 'var(--b)' }}>
        <ChevronsUpDown className="size-3.5" />+{count}
      </button>
      <span className="w-[1.8px] flex-1 bg-[var(--wire)]" />
    </div>
  );
}

/** Pan/zoom de l'arbre ; les repères de génération et le % suivent la vue sans rendu React. */
function usePZ(rail: React.RefObject<HTMLDivElement | null>, pct: React.RefObject<HTMLSpanElement | null>) {
  return usePanZoom<HTMLDivElement, HTMLDivElement>({
    min: 0.7, max: 9, doubleTap: 'zoom',
    onChange: v => {
      // Trame de points : espacement doublé aux faibles zooms pour rester discrète.
      const step = v.k < 0.25 ? 4 : v.k < 0.5 ? 2 : 1;
      rail.current?.parentElement?.querySelector<HTMLElement>('.canvas')?.style.setProperty('--gs', 28 * v.k * step + 'px');
      rail.current?.parentElement?.style.setProperty('--k', String(v.k));
      rail.current?.querySelectorAll<HTMLElement>('[data-row]').forEach(el => {
        el.style.top = v.y + py(+el.dataset.row!) * v.k + 'px';
      });
      if (pct.current) pct.current.textContent = Math.round(v.k * 100) + ' %';
    },
  });
}

const Card = memo(function Card({ p, me, selected, dim, hidden, onOpen }: { p: Person; me: boolean; selected: boolean; dim: boolean; hidden: boolean; onOpen: (id: number) => void }) {
  const x = px(p.pos!.x) - CARD_W / 2, y = py(p.pos!.row) - CARD_H / 2;
  const long = p.short.length > 11 || p.last.length > 13;
  return (
    <button
      data-id={p.id}
      onClick={() => onOpen(p.id)}
      data-dim={dim || undefined}
      data-hidden={hidden || undefined}
      aria-label={p.full + (p.span ? ', ' + p.span : '') + (me ? ' (vous)' : '')}
      className={`person branch-${p.branch} absolute flex items-center gap-3 rounded-2xl border bg-surface px-3 text-left shadow-card outline-none focus-visible:ring-2 focus-visible:ring-core ${selected ? 'border-transparent ring-2 ring-[var(--b)]' : 'border-line'}`}
      style={{ left: x, top: y, width: CARD_W, height: CARD_H, borderStyle: p.uncertain ? 'dashed' : undefined }}
    >
      <span className="absolute inset-y-3 left-0 w-[3px] rounded-r-full" style={{ background: 'var(--b)' }} />
      {me && <span className="absolute -left-1.5 -top-2.5 flex h-[22px] items-center rounded-full bg-gold px-2.5 text-[11px] font-bold text-paper shadow-card">Vous</span>}
      <Monogram p={p} size={40} ring={selected} />
      <span className="flex min-w-0 flex-col">
        <span className={`truncate font-display font-semibold leading-tight text-ink ${long ? 'text-[15px]' : 'text-[17px]'}`}>{p.short}</span>
        {p.last && <span className="truncate text-[10.5px] font-semibold uppercase tracking-[0.12em] text-ink-2">{p.last}</span>}
        <span className="tabular mt-1 truncate text-[11.5px] text-muted">{p.span || 'Dates à retrouver'}</span>
      </span>
      {(p.uncertain || p.docs.length > 0) && (
        <span className="absolute -right-1.5 -top-2 flex gap-1">
          {p.docs.length > 0 && (
            <span className="flex h-5 items-center gap-0.5 rounded-full bg-ink px-1.5 text-[10px] font-semibold text-paper shadow-card" title={`${p.docs.length} acte(s) numérisé(s)`}>
              <Paperclip className="size-3" strokeWidth={2.4} />{p.docs.length}
            </span>
          )}
          {p.uncertain && <span className="grid size-5 place-items-center rounded-full bg-wine text-[11px] font-bold text-paper shadow-card" title="À confirmer">?</span>}
        </span>
      )}
    </button>
  );
});

function Legend({ api: { model, me, desktop }, onClose }: { api: AppApi; onClose: () => void }) {
  const branches = (['core', 'pat', 'mat', 'conj'] as const).filter(b => model.people.some(p => p.pos && p.branch === b));
  const line = (s: LineStyle) => (
    <svg width="34" height="10"><path d="M2 5H32" stroke={STROKE[s].stroke} strokeWidth={STROKE[s].width} strokeDasharray={STROKE[s].dash} strokeLinecap="round" /></svg>
  );
  return (
    <div className={`absolute z-10 w-64 rounded-2xl border border-line bg-surface/95 p-4 text-[13px] text-ink-2 shadow-float backdrop-blur ${desktop ? 'bottom-20 left-1/2 -translate-x-1/2' : 'bottom-16 right-3'}`}>
      <div className="mb-2 flex items-center justify-between">
        <span className="font-display text-base font-semibold text-ink">Légende</span>
        <button onClick={onClose} aria-label="Fermer" className="text-muted hover:text-ink"><X className="size-4" /></button>
      </div>
      <ul className="space-y-1.5">
        <li className="flex items-center gap-3">{line('filiation')}Filiation</li>
        <li className="flex items-center gap-3">{line('hypothese')}Filiation à confirmer</li>
        <li className="flex items-center gap-3">{line('adoption')}Adoption</li>
        <li className="flex items-center gap-3">{line('union')}Union, mariage</li>
        <li className="flex items-center gap-3">
          <svg width="34" height="14" viewBox="-17 -7 34 14" fill="none" stroke="var(--gold)" strokeWidth={1.7} aria-hidden><path d={HEART} strokeLinejoin="round" /></svg>Couple non marié
        </li>
      </ul>
      <ul className="mt-3 grid grid-cols-2 gap-1.5 border-t border-line pt-3">
        {branches.map(b => (
          <li key={b} className={`branch-${b} flex items-center gap-2`}><span className="size-2.5 rounded-full" style={{ background: 'var(--b)' }} />{branchShort(model, me, b)}</li>
        ))}
        <li className="flex items-center gap-2"><span className="grid size-4 place-items-center rounded-full bg-wine text-[9px] font-bold text-paper">?</span>À confirmer</li>
      </ul>
      <p className="mt-3 border-t border-line pt-3 text-xs text-muted">Toucher une fiche éclaire sa lignée. Le trombone signale des actes numérisés.</p>
      <p className="mt-2 flex gap-2 text-xs text-muted"><ChevronsDownUp className="mt-0.5 size-3.5 shrink-0" />{desktop ? 'Clic droit (ou appui long au doigt)' : 'Appui long'} sur une fiche : réduire ou déplier la branche au-dessus d’elle.</p>
    </div>
  );
}
