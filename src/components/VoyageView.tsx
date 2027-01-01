import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Maximize, Minus, Pause, Play, Plus, RotateCcw, SkipBack, SkipForward } from 'lucide-react';
import type { AppApi } from '../App';
import { crew, cue, hop, kmOf, livesOf, progress, tempo, tripsOf, when, whereAt, type Trip } from '../lib/journey';
import { isApprox } from '../lib/dates';
import { ROOT } from '../lib/tree';
import { arcAt, arcPath, arcPoints, clusterSpots, type Cluster } from '../lib/filiation';
import { deName } from '../lib/kinship';
import type { Model } from '../lib/model';
import type { Spot } from '../lib/places';
import { usePanZoom, type View } from '../lib/usePanZoom';
import { FRANCE, Land, MERGE, frameOn, placeLabels } from './MapParts';
import { PlaceCard } from './MapView';
import { Ctl, Monogram } from './ui';

const FAR = 15; // km : en deçà, un déménagement se voit sur la carte mais n'entre pas dans le carnet de route
const NOW = new Date().getFullYear() + 0.9;
const TRAIL = 7; // années pendant lesquelles la trace d'un trajet reste visible
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const ease = (t: number) => (t < 0.5 ? 2 * t * t : 1 - 2 * (1 - t) * (1 - t));

/** Les années défilent et la famille se déplace, d'après les lieux et les dates des actes. */
export function VoyageView({ api, padRight, modes }: { api: AppApi; padRight: boolean; modes: React.ReactNode }) {
  const { model, desktop, mapFocus, selected } = api;
  const [subject, setSubject] = useState(mapFocus ?? api.me ?? ROOT);
  const [all, setAll] = useState(false);
  // Une personne cherchée devient le sujet du voyage ; ouvrir une fiche ne change pas de voyage.
  useEffect(() => { if (mapFocus && !selected) { setSubject(mapFocus); setAll(false); } }, [mapFocus]); // eslint-disable-line react-hooks/exhaustive-deps

  const { lives, trips, far, spots, moments, start, opening } = useMemo(() => {
    const ids = all ? model.people.map(p => p.id) : [...model.lineage(subject)];
    const lives = livesOf(model, ids), trips = tripsOf(lives), far = trips.filter(x => kmOf(x) >= FAR);
    const count = new Map<string, { spot: Spot; n: number }>();
    for (const l of lives) for (const s of l.stops) count.set(s.spot.name, { spot: s.spot, n: (count.get(s.spot.name)?.n ?? 0) + 1 });
    const spots = [...count.values()].sort((a, b) => b.n - a.n).map(c => c.spot);
    const own = new Set(ids);
    // Entre deux trajets, on raconte les naissances et les mariages ; les décès restent dans les fiches et la chronologie.
    const moments = model.timeline.filter(e => ['naissance', 'mariage'].includes(e.kind) && !isApprox(e.date) && e.ids.some(i => own.has(i))).map(e => ({ at: when(e.date), label: e.label, place: e.place.split(',')[0] }));
    const start = Math.floor(Math.min(NOW - 1, ...lives.map(l => l.start)));
    // On ouvre peu avant le premier départ : les années d'avant restent accessibles sur la frise.
    return { lives, trips, far, spots, moments, start, opening: Math.max(start, far.length ? Math.floor(far[0].depart) - 12 : start) };
  }, [model, subject, all]);

  const [t, setT] = useState(opening);
  const [playing, setPlaying] = useState(false);
  const [fast, setFast] = useState(false);
  const [picked, setPicked] = useState<string | null>(null);
  const [v, setV] = useState<View>({ x: 0, y: 0, k: 0.6 });
  const pz = usePanZoom<HTMLDivElement, HTMLDivElement>({ min: 0.3, max: 14, doubleTap: 'zoom', onChange: n => setV({ ...n }) });
  useEffect(() => { setT(opening); setPlaying(false); setPicked(null); }, [opening, subject, all]);

  // ---- Temps ----
  useEffect(() => {
    if (!playing) return;
    // Mouvement réduit : on passe d'une arrivée à l'autre, sans déplacement animé.
    if (reduced()) {
      const id = setInterval(() => setT(now => far.find(x => x.arrive > now + 0.01)?.arrive ?? NOW), 2600);
      return () => clearInterval(id);
    }
    let raf = 0, last = performance.now();
    const step = (n: number) => {
      const dt = Math.min(0.1, (n - last) / 1000);
      last = n;
      setT(now => Math.min(NOW, now + tempo(now, far) * dt * (fast ? 2 : 1)));
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [playing, fast, far]);
  useEffect(() => { if (t >= NOW - 0.01) setPlaying(false); }, [t]);
  const over = t >= NOW - 0.01;
  const toggle = () => { if (over) setT(opening); setPicked(null); setPlaying(p => over || !p); };
  const goTo = (x: number) => { setT(reduced() ? x + 3 : x); setPicked(null); setPlaying(!reduced()); };
  const next = hop(far, t, 1), prev = hop(far, t, -1);

  // ---- Cadrage ----
  const frame = useCallback((animate = true) => {
    const right = padRight ? 470 : 0;
    frameOn(pz, spots.length ? spots : FRANCE, desktop ? { l: 364 + 60, r: right + 110, t: 60, b: 200 } : { l: 40, r: 40, t: 80, b: 290 }, animate);
  }, [pz, spots, desktop, padRight]);
  const framed = useRef(false);
  useLayoutEffect(() => { frame(framed.current && !reduced()); framed.current = true; }, [frame]);
  const refit = useRef(frame);
  refit.current = frame;
  useEffect(() => {
    const on = () => refit.current(false);
    addEventListener('resize', on);
    return () => removeEventListener('resize', on);
  }, []);

  // ---- Présents et voyageurs ----
  const kq = 2 ** (Math.round(Math.log2(v.k) * 5) / 5);
  // Regroupement fixé par le zoom, pas par l'année : les points ne sautent pas pendant la lecture.
  const { clusters, where } = useMemo(() => {
    const clusters = clusterSpots(spots, MERGE / kq), where = new Map<string, Cluster>();
    for (const c of clusters) for (const s of c.spots) where.set(s.name, c);
    return { clusters, where };
  }, [spots, kq]);
  const at = new Map<string, number[]>();
  const fresh = new Map<string, number>();
  for (const l of lives) {
    const s = whereAt(l, t);
    if (!s) continue;
    at.set(s.name, [...(at.get(s.name) ?? []), l.id]);
    if (t - l.start < 1.5) fresh.set(where.get(s.name)!.spots[0].name, 1 - (t - l.start) / 1.5);
  }
  const px = (c: { x: number; y: number }) => ({ x: v.x + c.x * v.k, y: v.y + c.y * v.k });
  const present = clusters.flatMap(c => { const ids = c.spots.flatMap(s => at.get(s.name) ?? []); return ids.length ? [{ c, ids, ...px(c) }] : []; });
  const moves = trips.flatMap(x => {
    const a = where.get(x.from.name)!, b = where.get(x.to.name)!;
    if (a === b || t < x.depart || t > x.arrive + TRAIL) return [];
    const p = px(a), q = px(b), d = arcPath(p.x, p.y, q.x, q.y), k = ease(progress(x, t));
    return [{ x, d, k, head: k < 1 ? arcAt(d, k) : null, fade: Math.max(0, 1 - Math.max(0, t - x.arrive) / TRAIL) }];
  });
  const shown = desktop ? 3 : 1; // prénoms écrits sous des voyageurs
  const heads = moves.flatMap(m => (m.head ? [m.head] : []));

  const labels = placeLabels(present.map(o => {
    const here = o.c.spots.filter(s => at.has(s.name)).map(s => s.name);
    return {
      key: o.c.spots[0].name, x: o.x, y: o.y,
      title: here.slice(0, 2).join(', ') + (here.length > 2 ? ` +${here.length - 2}` : ''),
      names: o.ids.slice(0, 3).map(i => model.byId.get(i)!.short).join(', ') + (o.ids.length > 3 ? ` +${o.ids.length - 3}` : ''),
    };
  }), [...present, ...heads], moves.filter(m => m.head).flatMap(m => arcPoints(m.d)), (pz.container.current?.clientWidth ?? 0) - (padRight ? 470 : 0), desktop ? 344 : 0);

  // ---- Récit ----
  const active = far.filter(x => t >= x.depart && t <= x.arrive + 1);
  const current = active.find(x => t <= x.arrive) ?? active.at(-1) ?? null;
  const moment = moments.findLast(m => m.at <= t) ?? null;
  const open = picked ? present.find(o => o.c.spots.some(s => s.name === picked)) : null;
  const who = model.byId.get(subject)!;
  const scope = (
    <div role="group" aria-label="Personnes suivies" className="flex items-center gap-1 text-[12.5px] font-medium">
      {([[false, 'Lignée ' + deName(who.short)], [true, 'Toute la famille']] as const).map(([k, label]) => (
        <button key={label} aria-pressed={all === k} onClick={() => setAll(k)} className={`rounded-full px-2.5 py-1 outline-none transition focus-visible:ring-2 focus-visible:ring-core ${all === k ? 'bg-paper-2 text-ink' : 'text-muted hover:text-ink'}`}>{label}</button>
      ))}
    </div>
  );

  return (
    <div className="absolute inset-0 overflow-hidden">
      <div ref={pz.container} onClick={() => setPicked(null)} className="canvas absolute inset-0 select-none" role="application" aria-label="Carte du voyage de la famille : glisser pour se déplacer, pincer ou molette pour zoomer">
        <svg className="absolute inset-0 size-full" aria-hidden>
          <Land v={v} />
          {moves.map(({ x, d, k, fade }) => (
            <g key={x.key} className={`branch-${model.byId.get(x.people[0])!.branch}`} fill="none" stroke="var(--b)" strokeLinecap="round" opacity={fade}>
              <path d={d} strokeWidth={1.5} strokeDasharray="2 6" opacity={0.5} />
              {x.sure && <path d={d} strokeWidth={1.5 + Math.min(3, x.people.length)} pathLength={1} strokeDasharray={`${k} 1`} />}
            </g>
          ))}
        </svg>

        {present.map(({ c, ids, x, y }) => {
          const key = c.spots[0].name, me = !all && ids.includes(subject), size = Math.min(34, 17 + 3 * Math.sqrt(ids.length)), glow = fresh.get(key);
          return (
            <button key={key} onClick={e => { e.stopPropagation(); setPlaying(false); setPicked(key); }} aria-label={`${c.spots.filter(s => at.has(s.name)).map(s => s.name).join(', ')} : ${ids.map(i => model.byId.get(i)!.full).join(', ')}`}
              className={`branch-${mainBranch(model, ids)} absolute left-0 top-0 grid size-9 place-items-center rounded-full outline-none focus-visible:ring-2 focus-visible:ring-core ${me ? 'z-[2]' : 'z-[1]'}`} style={{ transform: `translate(${x - 18}px, ${y - 18}px)` }}>
              {glow != null && <span className="absolute rounded-full border-2 border-[var(--b)]" style={{ inset: -14 * (1 - glow), opacity: glow }} />}
              <span className="voyage-dot tabular grid place-items-center rounded-full bg-[var(--b)] text-[11px] font-bold text-surface shadow-card"
                style={{ width: size, height: size, boxShadow: me ? '0 0 0 2px var(--surface), 0 0 0 4px var(--b)' : '0 0 0 2px var(--surface)' }}>
                {ids.length > 1 ? ids.length : ''}
              </span>
            </button>
          );
        })}
        {labels.map(l => (
          <span key={l.key} className="map-label pointer-events-none absolute left-0 top-0 whitespace-nowrap leading-tight" style={{ transform: `translate(${l.lx}px, ${l.ly}px)`, width: l.w, textAlign: l.align }}>
            <span className="block text-[12.5px] font-semibold text-ink">{l.title}</span>
            <span className="block text-[11px] text-ink-2">{l.names}</span>
          </span>
        ))}
        {moves.map(({ x, head }) => head && (
          <span key={x.key} className="pointer-events-none absolute left-0 top-0 z-[3] flex flex-col items-center" style={{ transform: `translate(${head.x}px, ${head.y}px) translate(-50%, ${desktop ? -17 : -13}px)` }}>
            <span className="flex -space-x-3">{x.people.slice(0, 3).map(i => <span key={i} className="rounded-full shadow-card ring-2 ring-surface"><Monogram p={model.byId.get(i)!} size={desktop ? 34 : 26} /></span>)}</span>
            <span className="map-label mt-1 whitespace-nowrap text-[11.5px] font-semibold text-ink">{x.people.slice(0, shown).map(i => model.byId.get(i)!.short).join(', ')}{x.people.length > shown ? ` +${x.people.length - shown}` : ''}</span>
          </span>
        ))}
      </div>

      {open && <PlaceCard api={api} cluster={open.c} at={at} pos={open} title={'Présents en ' + Math.floor(t)} onPick={id => { setPicked(null); api.openPerson(id, { view: 'carte' }); }} onClose={() => setPicked(null)} />}

      <div className="absolute left-3 top-3 z-10 flex flex-col gap-3 lg:bottom-5 lg:left-5 lg:top-5 lg:w-[324px]">
        {modes}
        {desktop && <Log model={model} trips={far} active={active} current={current} head={scope} onGo={x => goTo(cue(x))} />}
      </div>

      <section aria-label="Frise des années" className="absolute inset-x-3 bottom-3 z-10 rounded-3xl border border-line bg-surface/95 p-3.5 shadow-float backdrop-blur lg:bottom-5 lg:left-[364px]" style={{ right: desktop ? (padRight ? 470 : 0) + 76 : undefined }}>
        <div className="flex items-center gap-3">
          <button onClick={toggle} aria-label={playing ? 'Mettre en pause' : over ? 'Recommencer' : 'Lancer le voyage'} title={playing ? 'Pause' : over ? 'Recommencer' : 'Lancer le voyage'}
            className="grid size-12 shrink-0 place-items-center rounded-full bg-ink text-paper outline-none transition focus-visible:ring-2 focus-visible:ring-core focus-visible:ring-offset-2 active:scale-95">
            {playing ? <Pause className="size-5 fill-current" /> : over ? <RotateCcw className="size-5" /> : <Play className="ml-0.5 size-5 fill-current" />}
          </button>
          <span className="tabular w-[84px] shrink-0 font-display text-[32px] font-semibold leading-none text-ink">{Math.floor(t)}</span>
          <div className="min-w-0 flex-1 leading-snug max-lg:hidden">{current ? <Now model={model} x={current} /> : <Quiet m={moment} />}</div>
          <div className="ml-auto flex shrink-0 items-center">
            <Ctl label="Trajet précédent" disabled={prev == null} onClick={() => goTo(prev!)}><SkipBack className="size-4" /></Ctl>
            <Ctl label="Trajet suivant" disabled={next == null} onClick={() => goTo(next!)}><SkipForward className="size-4" /></Ctl>
            <button onClick={() => setFast(f => !f)} aria-pressed={fast} aria-label="Vitesse double" title="Vitesse double" className={`tabular h-8 rounded-full px-2.5 text-[12.5px] font-semibold transition ${fast ? 'bg-paper-2 text-ink' : 'text-muted hover:text-ink'}`}>×2</button>
          </div>
        </div>
        {!desktop && <div className="mt-2.5 min-h-[56px] leading-snug">{current ? <Now model={model} x={current} /> : <Quiet m={moment} />}</div>}
        <Band model={model} trips={far} start={start} t={t} onT={y => { setPlaying(false); setPicked(null); setT(y); }} />
        {!desktop && <div className="-mb-1 mt-1 flex justify-center">{scope}</div>}
      </section>

      <div className={`absolute z-10 flex gap-1 rounded-full border border-line bg-surface/90 p-1 shadow-card backdrop-blur ${desktop ? 'bottom-5 flex-col' : 'right-3 top-14 flex-col'}`} style={desktop ? { right: (padRight ? 470 : 0) + 20 } : undefined}>
        <Ctl label="Zoomer" onClick={() => pz.zoomAt(1.5, undefined, undefined, true)}><Plus className="size-4" /></Ctl>
        <Ctl label="Dézoomer" onClick={() => pz.zoomAt(1 / 1.5, undefined, undefined, true)}><Minus className="size-4" /></Ctl>
        <Ctl label="Recadrer" onClick={() => frame()}><Maximize className="size-4" /></Ctl>
      </div>
    </div>
  );
}

function mainBranch(m: Model, ids: number[]) {
  const n = new Map<string, number>();
  for (const i of ids) { const b = m.byId.get(i)!.branch; n.set(b, (n.get(b) ?? 0) + 1); }
  return [...n].sort((a, b) => b[1] - a[1])[0][0];
}

/** Trajet en cours : qui, d'où, vers où, et l'acte qui le prouve. */
function Now({ model, x }: { model: Model; x: Trip }) {
  return (
    <>
      <p className="line-clamp-1 text-[14px] font-medium text-ink">{crew(model, x.people)}</p>
      <p className="line-clamp-1 text-[12.5px] text-ink-2">{x.from.name} → {x.to.name}</p>
      <p className="line-clamp-1 text-[11.5px] text-muted">{Math.floor(x.arrive)} · {x.why}</p>
    </>
  );
}
/** Entre deux trajets : le dernier événement de la famille. */
function Quiet({ m }: { m: { at: number; label: string; place: string } | null }) {
  if (!m) return <p className="text-[13px] text-muted">Lancez le voyage, ou faites glisser la frise.</p>;
  return (
    <>
      <p className="line-clamp-2 text-[13.5px] text-ink-2">{m.label}</p>
      <p className="line-clamp-1 text-[11.5px] text-muted">{Math.floor(m.at)}{m.place ? ' · ' + m.place : ''}</p>
    </>
  );
}

/** Frise : un trait par trajet, plus haut quand il est long. */
function Band({ model, trips, start, t, onT }: { model: Model; trips: Trip[]; start: number; t: number; onT: (t: number) => void }) {
  const pos = (y: number) => ((y - start) / (NOW - start)) * 100;
  const span = NOW - start, gap = span > 180 ? 50 : span > 90 ? 25 : 10;
  const marks = Array.from({ length: Math.ceil(span / gap) + 1 }, (_, i) => Math.ceil(start / gap) * gap + i * gap).filter(y => pos(y) > 2 && pos(y) < 97);
  return (
    <div className="relative mt-2.5 h-11 rounded-lg focus-within:ring-2 focus-within:ring-core">
      <div className="absolute inset-x-0 bottom-[18px] h-[3px] rounded-full bg-line" />
      <div className="absolute bottom-[18px] left-0 h-[3px] rounded-full bg-ink" style={{ width: pos(t) + '%' }} />
      {trips.map(x => (
        <span key={x.key} className={`branch-${model.byId.get(x.people[0])!.branch} absolute bottom-[21px] w-[2px] -translate-x-1/2 rounded-t-full bg-[var(--b)]`}
          style={{ left: pos(x.arrive) + '%', height: 6 + Math.min(14, Math.sqrt(kmOf(x)) * 0.6), opacity: x.arrive <= t + 0.01 ? 1 : 0.4 }} />
      ))}
      <span className="absolute bottom-[19.5px] size-4 -translate-x-1/2 translate-y-1/2 rounded-full border-[3px] border-surface bg-ink shadow-card" style={{ left: pos(t) + '%' }} />
      {marks.map(y => <span key={y} className="tabular absolute bottom-0 -translate-x-1/2 text-[10.5px] text-muted" style={{ left: pos(y) + '%' }}>{y}</span>)}
      <input type="range" min={start} max={NOW} step={0.1} value={t} onChange={e => onT(+e.target.value)} aria-label="Année" aria-valuetext={String(Math.floor(t))} className="absolute inset-0 size-full cursor-pointer opacity-0" />
    </div>
  );
}

/** Carnet de route : tous les trajets ; celui en cours est mis en avant, on touche un trajet pour le revoir. */
function Log({ model, trips, active, current, head, onGo }: { model: Model; trips: Trip[]; active: Trip[]; current: Trip | null; head: React.ReactNode; onGo: (x: Trip) => void }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = current && box.current?.querySelector<HTMLElement>(`[data-trip="${CSS.escape(current.key)}"]`);
    if (el) box.current!.scrollTo({ top: el.offsetTop - box.current!.clientHeight / 3, behavior: reduced() ? 'auto' : 'smooth' });
  }, [current]);
  return (
    <section aria-label="Carnet de route" className="flex min-h-0 flex-1 flex-col rounded-3xl border border-line bg-surface/95 shadow-float backdrop-blur">
      <div className="px-4 pb-2.5 pt-4">
        <h2 className="mb-2 font-display text-[19px] font-semibold leading-tight text-ink">Carnet de route</h2>
        <div className="-ml-1">{head}</div>
      </div>
      <div ref={box} className="sheet-scroll relative min-h-0 flex-1 overflow-y-auto border-t border-line p-2">
        {!trips.length && <p className="p-3 text-[13px] text-muted">Aucun déplacement connu pour cette lignée : ses actes sont tous au même endroit, ou sans lieu.</p>}
        {trips.map(x => {
          const on = active.includes(x);
          return (
            <button key={x.key} data-trip={x.key} onClick={() => onGo(x)} aria-current={on || undefined}
              className={`branch-${model.byId.get(x.people[0])!.branch} flex w-full gap-3 rounded-xl px-2 py-2 text-left transition ${on ? 'bg-[var(--bs)]' : 'hover:bg-paper-2'}`}>
              <span className="tabular w-9 shrink-0 pt-px text-[13px] font-semibold text-[var(--b)]">{Math.floor(x.arrive)}</span>
              <span className="min-w-0 leading-snug">
                <span className="block text-[13.5px] font-medium text-ink">{crew(model, x.people)}</span>
                <span className="block text-[12.5px] text-ink-2">{x.from.name} → {x.to.name}</span>
                <span className="block text-[11.5px] text-muted">{x.why}</span>
              </span>
            </button>
          );
        })}
      </div>
      <p className="border-t border-line px-4 py-2.5 text-[11.5px] leading-snug text-muted">L’année est celle de l’acte qui prouve l’arrivée ; le moment du départ est estimé. Trajet en pointillé seul : à confirmer.</p>
    </section>
  );
}
