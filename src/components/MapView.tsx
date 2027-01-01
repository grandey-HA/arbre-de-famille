import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, ChevronDown, IdCard, Maximize, Minus, Plus, X } from 'lucide-react';
import type { AppApi } from '../App';
import type { Person } from '../lib/model';
import { arcPath, arcPoints, clusterSpots, filiation, levelLabel, type Cluster, type Kin, type Link } from '../lib/filiation';
import { spotOf, town, type Spot } from '../lib/places';
import { usePanZoom, type View } from '../lib/usePanZoom';
import { FRANCE, Land, MERGE, frameOn, placeLabels, type Pt } from './MapParts';
import { Ctl, Monogram } from './ui';

const born = (p: Person) => (p.birth?.lieu ? `Né${p.sex === 'F' ? 'e' : ''} à ${town(p.birth.lieu)}` : 'Lieu de naissance à trouver');

export function MapView({ api, padRight, modes }: { api: AppApi; padRight: boolean; modes: React.ReactNode }) {
  const { model, desktop, mapFocus, focusOnMap } = api;
  const focus = mapFocus ? model.byId.get(mapFocus) ?? null : null;
  const [depth, setDepth] = useState(1);
  const [v, setV] = useState<View>({ x: 0, y: 0, k: 0.6 });
  const [picked, setPicked] = useState<string | null>(null);
  const card = useRef<HTMLDivElement>(null);
  const pz = usePanZoom<HTMLDivElement, HTMLDivElement>({ min: 0.3, max: 14, doubleTap: 'zoom', onChange: n => setV({ ...n }) });

  // Tous les lieux, avec leurs personnes.
  const { spots, at } = useMemo(() => {
    const at = new Map<string, number[]>(), spots = new Map<string, Spot>();
    for (const p of model.people) {
      const s = spotOf(p.birth?.lieu);
      if (!s) continue;
      spots.set(s.name, s);
      at.set(s.name, [...(at.get(s.name) ?? []), p.id]);
    }
    return { spots, at };
  }, [model]);

  const tree = useMemo(() => (focus ? filiation(model, focus.id) : null), [model, focus]);
  const max = tree?.ancestors.length ?? 0;
  const shown = Math.min(depth, max);
  useEffect(() => { setDepth(1); setPicked(null); }, [mapFocus]);

  /** Personnes affichées, par lieu ; la personne choisie en tête. */
  const active = useMemo(() => {
    const m = new Map<string, number[]>();
    if (!focus || !tree) return m;
    const add = (name: string | undefined, id: number) => { if (name) m.set(name, [...(m.get(name) ?? []), id]); };
    add(spotOf(focus.birth?.lieu)?.name, focus.id);
    for (const k of [...tree.children, ...tree.ancestors.slice(0, shown).flat()]) add(k.spot?.name, k.id);
    return m;
  }, [focus, tree, shown]);
  const links = useMemo(() => (tree ? [...tree.childLinks, ...tree.links.slice(0, shown).flat()] : []), [tree, shown]);

  // ---- Cadrage ----
  const frame = useCallback((names: Iterable<string>, animate = true) => {
    const c = pz.container.current, pts: Pt[] = [...names].map(n => spots.get(n)!).filter(Boolean);
    if (!focus) pts.push(...FRANCE);
    if (!c?.clientWidth || !pts.length) return;
    const h = card.current?.offsetHeight ?? 0;
    const inset = desktop
      ? { l: (focus ? 344 : 0) + 120, r: (padRight ? 470 : 0) + 170, t: 70, b: 60 }
      : focus ? { l: 50, r: 50, t: 90, b: h + 50 } : { l: 24, r: 24, t: 70, b: 70 };
    frameOn(pz, pts, inset, animate);
  }, [pz, spots, desktop, padRight, focus]);

  const target = active.size ? active : spots;
  const first = useRef(true);
  useLayoutEffect(() => { frame(target.keys(), !first.current); first.current = false; }, [frame, target]);
  const refit = useRef(() => {});
  refit.current = () => frame(target.keys(), false);
  useEffect(() => {
    const on = () => refit.current();
    addEventListener('resize', on);
    return () => removeEventListener('resize', on);
  }, []);

  // ---- Points et arcs ----
  const kq = 2 ** (Math.round(Math.log2(v.k) * 5) / 5); // palier de zoom : les regroupements ne changent pas à chaque image
  const { lit, rest, where } = useMemo(() => {
    const order = (m: Map<string, number[]>) => [...m.keys()].map(n => spots.get(n)!);
    const byCount = (m: Map<string, number[]>, l: Spot[]) => l.sort((a, b) => m.get(b.name)!.length - m.get(a.name)!.length);
    const lit = clusterSpots(order(active), MERGE / kq);
    const near = (s: Spot) => lit.some(c => Math.hypot(c.x - s.x, c.y - s.y) < MERGE / kq);
    const rest = clusterSpots(byCount(at, order(at).filter(s => !active.has(s.name) && !near(s))), MERGE / kq);
    const where = new Map<string, Cluster>();
    for (const c of lit) for (const s of c.spots) where.set(s.name, c);
    return { lit, rest, where };
  }, [active, at, spots, kq]);

  const arcs = useMemo(() => {
    const m = new Map<string, Link & { a: Cluster; b: Cluster }>();
    for (const l of links) {
      const a = where.get(l.from), b = where.get(l.to);
      if (!a || !b || a === b) continue;
      const key = [a.spots[0].name, b.spots[0].name].sort().join('→');
      const old = m.get(key);
      if (!old || (old.gap && !l.gap)) m.set(key, { ...l, a, b });
    }
    return [...m];
  }, [links, where]);

  const px = (c: { x: number; y: number }) => ({ x: v.x + c.x * v.k, y: v.y + c.y * v.k });
  const people = (c: Cluster, m: Map<string, number[]>) => c.spots.flatMap(s => m.get(s.name) ?? []);
  const title = (c: Cluster) => c.spots.slice(0, 2).map(s => s.name).join(', ') + (c.spots.length > 2 ? ` +${c.spots.length - 2}` : '');

  const drawn = arcs.map(([key, l]) => { const a = px(l.a), b = px(l.b); return { key, l, d: arcPath(a.x, a.y, b.x, b.y) }; });
  const labelled = focus ? lit : rest;
  const labels = placeLabels(labelled.map(c => {
    const ids = people(c, focus ? active : at);
    const names = ids.slice(0, 3).map(i => model.byId.get(i)!.short).join(', ') + (ids.length > 3 ? ` +${ids.length - 3}` : '');
    return { c, ...px(c), title: title(c), names: focus ? names : '' };
  }), [...lit, ...rest].map(px), drawn.flatMap(a => arcPoints(a.d)), pz.container.current?.clientWidth ?? 0);

  const pick = (c: Cluster) => {
    const ids = people(c, at);
    if (ids.length === 1) focusOnMap(ids[0]); else setPicked(c.spots[0].name);
  };
  const open = picked ? [...lit, ...rest].find(c => c.spots.some(s => s.name === picked)) : null;

  return (
    <div className="absolute inset-0 overflow-hidden">
      <div ref={pz.container} onClick={() => setPicked(null)} className="canvas absolute inset-0 select-none" role="application" aria-label="Carte des lieux de naissance : glisser pour se déplacer, pincer ou molette pour zoomer">
        <svg className="absolute inset-0 size-full" aria-hidden>
          <Land v={v} />
          {drawn.map(({ key, l, d }) => {
            const p = model.byId.get(l.person)!;
            return (
              <g key={mapFocus + key} className={`branch-${p.branch}`} fill="none" strokeLinecap="round">
                <path d={d} stroke="var(--b)" strokeWidth={6} opacity={0.1} />
                <path d={d} stroke="var(--b)" strokeWidth={2} pathLength={l.gap ? undefined : 1} className={l.gap ? 'arc-gap' : 'arc'} />
              </g>
            );
          })}
        </svg>

        {rest.map(c => {
          const { x, y } = px(c), n = people(c, at).length;
          return (
            <button key={c.spots[0].name} onClick={e => { e.stopPropagation(); pick(c); }} aria-label={`${title(c)}, ${n} naissance${n > 1 ? 's' : ''}`}
              className="absolute left-0 top-0 grid size-9 place-items-center rounded-full outline-none focus-visible:ring-2 focus-visible:ring-core" style={{ transform: `translate(${x - 18}px, ${y - 18}px)` }}>
              {focus
                ? <span className="size-2 rounded-full bg-line-2" />
                : <span className="tabular grid size-[22px] place-items-center rounded-full bg-core text-[11px] font-bold text-surface shadow-card ring-2 ring-surface">{n}</span>}
            </button>
          );
        })}
        {lit.map(c => {
          const { x, y } = px(c), ids = people(c, active), me = ids.includes(mapFocus!);
          const p = model.byId.get(me ? mapFocus! : ids[0])!, size = me ? 24 : 18;
          return (
            <button key={'a' + c.spots[0].name} onClick={e => { e.stopPropagation(); pick(c); }} aria-label={`${title(c)} : ${ids.map(i => model.byId.get(i)!.full).join(', ')}`}
              className={`branch-${p.branch} absolute left-0 top-0 grid size-9 place-items-center rounded-full outline-none focus-visible:ring-2 focus-visible:ring-core ${me ? 'z-[2]' : 'z-[1]'}`} style={{ transform: `translate(${x - 18}px, ${y - 18}px)` }}>
              <span className="tabular grid place-items-center rounded-full bg-[var(--b)] text-[11px] font-bold text-surface shadow-card"
                style={{ width: size, height: size, boxShadow: me ? '0 0 0 2px var(--surface), 0 0 0 4px var(--b)' : '0 0 0 2px var(--surface)' }}>
                {ids.length > 1 ? ids.length : ''}
              </span>
            </button>
          );
        })}
        {labels.map(l => (
          <span key={l.title} className="map-label pointer-events-none absolute left-0 top-0 whitespace-nowrap leading-tight" style={{ transform: `translate(${l.lx}px, ${l.ly}px)`, width: l.w, textAlign: l.align }}>
            <span className="block text-[12.5px] font-semibold text-ink">{l.title}</span>
            {l.names && <span className="block text-[11px] text-ink-2">{l.names}</span>}
          </span>
        ))}
      </div>

      {open && <PlaceCard api={api} cluster={open} at={at} pos={px(open)} onPick={id => { setPicked(null); focusOnMap(id); }} onClose={() => setPicked(null)} />}

      <div className="absolute left-3 top-3 z-10 lg:left-5 lg:top-5">{modes}</div>

      {focus && tree ? (
        <FocusCard ref={card} api={api} p={focus} kids={tree.children} ancestors={tree.ancestors} shown={shown} dashed={links.some(l => l.gap)} setDepth={setDepth} />
      ) : (
        <div className="pointer-events-none absolute inset-x-3 bottom-4 flex justify-center lg:bottom-auto lg:top-4">
          <p className="rounded-full border border-line bg-surface/90 px-4 py-2 text-center text-[13px] text-ink-2 shadow-card backdrop-blur">Touchez un lieu, puis une personne, pour voir d’où vient sa famille.</p>
        </div>
      )}

      <div className={`absolute z-10 flex gap-1 rounded-full border border-line bg-surface/90 p-1 shadow-card backdrop-blur ${desktop ? 'bottom-5 flex-col' : 'top-3'}`} style={{ right: (padRight ? 470 : 0) + (desktop ? 20 : 12) }}>
        <Ctl label="Zoomer" onClick={() => pz.zoomAt(1.5, undefined, undefined, true)}><Plus className="size-4" /></Ctl>
        <Ctl label="Dézoomer" onClick={() => pz.zoomAt(1 / 1.5, undefined, undefined, true)}><Minus className="size-4" /></Ctl>
        <Ctl label="Recadrer" onClick={() => frame(target.keys())}><Maximize className="size-4" /></Ctl>
      </div>
    </div>
  );
}

/** Personne choisie, réglage des générations et noms affichés. */
function FocusCard({ ref, api, p, kids, ancestors, shown, dashed, setDepth }: {
  ref: React.Ref<HTMLDivElement>; api: AppApi; p: Person; kids: Kin[]; ancestors: Kin[][]; shown: number; dashed: boolean; setDepth: (n: number) => void;
}) {
  const [names, setNames] = useState(api.desktop);
  const max = ancestors.length;
  const groups = [
    ...(kids.length ? [{ label: 'Enfants', list: kids }] : []),
    ...ancestors.slice(0, shown).map((list, i) => ({ label: levelLabel(i + 1), list })),
  ];
  return (
    <section ref={ref} aria-label="Lignée sur la carte" className="absolute inset-x-3 bottom-3 z-10 flex max-h-[62%] flex-col rounded-3xl border border-line bg-surface/95 shadow-float backdrop-blur lg:inset-x-auto lg:bottom-auto lg:left-5 lg:top-[66px] lg:max-h-[calc(100%-86px)] lg:w-[324px]">
      <div className="flex items-start gap-3 p-4 pb-3">
        <Monogram p={p} size={44} ring />
        <div className="min-w-0 flex-1">
          <h2 className="font-display text-[19px] font-semibold leading-tight text-ink">{p.short} {p.last}</h2>
          <p className="mt-0.5 text-[12.5px] text-muted">{born(p)}{p.span ? ' · ' + p.span : ''}</p>
        </div>
        <button onClick={() => api.focusOnMap(null)} aria-label="Revenir à toute la famille" title="Revenir à toute la famille" className="-mr-1 -mt-1 grid size-8 shrink-0 place-items-center rounded-full text-muted transition hover:bg-paper-2 hover:text-ink"><X className="size-4" /></button>
      </div>

      <div className="mx-4 flex items-center gap-1 rounded-full border border-line bg-paper/70 p-1">
        <Ctl label="Redescendre d’une génération" onClick={() => setDepth(shown - 1)} disabled={shown === 0}><ArrowDown className="size-4" /></Ctl>
        <p className="min-w-0 flex-1 text-center text-[12.5px] font-medium leading-tight text-ink" aria-live="polite">
          {max === 0 ? 'Parents inconnus' : shown === 0 ? 'Sans les ascendants' : levelLabel(shown)}
          {max > 0 && <span className="tabular block text-[11px] font-normal text-muted">{shown} sur {max} génération{max > 1 ? 's' : ''}</span>}
        </p>
        <button onClick={() => setDepth(shown + 1)} disabled={shown >= max} className="flex h-9 items-center gap-1.5 rounded-full bg-ink px-3.5 text-[13px] font-medium text-paper transition active:scale-95 disabled:opacity-30">
          <ArrowUp className="size-4" />Remonter
        </button>
      </div>

      <div className="flex items-center gap-1 px-3 py-2">
        <button onClick={() => api.openPerson(p.id, { view: 'carte' })} className="flex items-center gap-1.5 rounded-full px-2.5 py-1.5 text-[12.5px] font-medium text-ink-2 hover:bg-paper-2 hover:text-ink"><IdCard className="size-4" />Ouvrir la fiche</button>
        {groups.length > 0 && (
          <button onClick={() => setNames(n => !n)} aria-expanded={names} className="ml-auto flex items-center gap-1 rounded-full px-2.5 py-1.5 text-[12.5px] font-medium text-ink-2 hover:bg-paper-2 hover:text-ink">
            Noms<ChevronDown className={`size-4 transition ${names ? 'rotate-180' : ''}`} />
          </button>
        )}
      </div>

      {names && groups.length > 0 && (
        <div className="sheet-scroll min-h-0 overflow-y-auto border-t border-line px-2 pb-3">
          {groups.map(g => (
            <div key={g.label}>
              <h3 className="px-2 pb-1 pt-3 text-[10.5px] font-semibold uppercase tracking-[0.12em] text-muted">{g.label}</h3>
              {g.list.map(k => {
                const q = api.model.byId.get(k.id)!;
                return (
                  <button key={k.id} onClick={() => api.focusOnMap(k.id)} className="flex w-full items-center gap-2.5 rounded-xl px-2 py-1.5 text-left transition hover:bg-paper-2">
                    <Monogram p={q} size={28} />
                    <span className="min-w-0 flex-1 leading-tight">
                      <span className="block truncate text-[13.5px] font-medium text-ink">{q.short} {q.last}</span>
                      <span className={`block truncate text-[11.5px] text-muted ${k.spot ? '' : 'italic'}`}>{k.spot ? k.spot.name : 'Lieu de naissance à trouver'}{/adopti|selon/.test(k.label) ? ' · ' + k.label.toLowerCase() : ''}</span>
                    </span>
                  </button>
                );
              })}
            </div>
          ))}
          {dashed && (
            <p className="mx-2 mt-3 flex gap-2 border-t border-line pt-3 text-[11.5px] leading-snug text-muted">
              <svg width="26" height="8" className="mt-1 shrink-0" aria-hidden><path d="M2 4H24" stroke="var(--b, var(--muted))" strokeWidth="2" strokeDasharray="2 5" strokeLinecap="round" /></svg>
              Pointillé : lien à confirmer, ou qui saute une personne dont le lieu de naissance est inconnu.
            </p>
          )}
        </div>
      )}
    </section>
  );
}

/** Personnes d'un endroit : celles qui y sont nées, ou celles qui s'y trouvent pendant le voyage. */
export function PlaceCard({ api, cluster, at, pos, title = 'Naissances', onPick, onClose }: {
  api: AppApi; cluster: Cluster; at: Map<string, number[]>; pos: { x: number; y: number }; title?: string; onPick: (id: number) => void; onClose: () => void;
}) {
  const { model, desktop } = api;
  const box = useRef<HTMLDivElement>(null);
  const [p, setP] = useState({ left: pos.x + 18, top: pos.y - 20 });
  useLayoutEffect(() => {
    const el = box.current, parent = el?.offsetParent as HTMLElement | null;
    if (!el || !parent) return;
    const left = pos.x + 18 + el.offsetWidth > parent.clientWidth - 8 ? pos.x - 18 - el.offsetWidth : pos.x + 18;
    setP({ left: Math.max(8, left), top: Math.max(8, Math.min(pos.y - 20, parent.clientHeight - el.offsetHeight - 8)) });
  }, [pos.x, pos.y]);
  return (
    <div ref={box} role="dialog" aria-label={title + ' : ' + cluster.spots.map(s => s.name).join(', ')}
      className={`absolute z-20 max-h-[60%] w-64 overflow-y-auto rounded-2xl border border-line bg-surface p-2 shadow-float ${desktop ? '' : '!inset-x-3 !bottom-3 !top-auto w-auto'}`} style={p}>
      <button onClick={onClose} aria-label="Fermer" className="absolute right-2 top-2 grid size-7 place-items-center rounded-full text-muted hover:bg-paper-2 hover:text-ink"><X className="size-4" /></button>
      {cluster.spots.filter(s => at.get(s.name)?.length).map(s => (
        <div key={s.name}>
          <h3 className="px-2 pb-1 pt-1.5 font-display text-[16px] font-semibold text-ink">{s.name}</h3>
          {(at.get(s.name) ?? []).map(id => {
            const q = model.byId.get(id)!;
            return (
              <button key={id} onClick={() => onPick(id)} className="flex w-full items-center gap-2.5 rounded-xl px-2 py-1.5 text-left transition hover:bg-paper-2">
                <Monogram p={q} size={30} />
                <span className="min-w-0 leading-tight">
                  <span className="block truncate text-[13.5px] font-medium text-ink">{q.short} {q.last}</span>
                  <span className="tabular block truncate text-[11.5px] text-muted">{q.span}</span>
                </span>
              </button>
            );
          })}
        </div>
      ))}
    </div>
  );
}
