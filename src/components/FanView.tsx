import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ArrowDown, Crosshair, Maximize2, Minus, Plus } from 'lucide-react';
import type { AppApi } from '../App';
import { ROOT } from '../lib/tree';
import { blend, fanBounds, fanLayout, labelOf, pointAt, sectorPath, type FanNode, type Sector } from '../lib/fan';
import { deName } from '../lib/kinship';
import { usePanZoom } from '../lib/usePanZoom';
import { Ctl, Monogram, Step } from './ui';

const MORPH = 750;
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const clamp = (v: number) => Math.max(0, Math.min(1, v));

/** Éventail des ancêtres : une personne au centre, une génération par anneau. Toucher quelqu'un le place au centre. */
export function FanView({ api, modes }: { api: AppApi; modes: React.ReactNode }) {
  const { model, desktop, selected, center } = api;
  const home = api.me ?? ROOT;
  const [root, setRoot] = useState(selected ?? center ?? home);
  const [depth, setDepth] = useState(desktop ? 6 : 3);
  const [hover, setHover] = useState<string | null>(null);
  const [tall, setTall] = useState(!desktop);
  // Écran en hauteur : l'éventail se referme presque en cercle pour garder de la largeur.
  const sweep = tall ? 5.3 : 3.75;
  const fan = useMemo(() => fanLayout(model, root, { depth, sweep, compact: !desktop }), [model, root, depth, sweep, desktop]);
  const person = model.byId.get(root)!;
  const shownDepth = Math.min(depth, Math.max(1, fan.max));

  const pz = usePanZoom<HTMLDivElement, HTMLDivElement>({ min: 0.6, max: 8 });

  // Le centre suit l'adresse (fermer une fiche ne le déplace pas), puis la fiche choisie dans une liste ou la recherche.
  const first = useRef(true);
  useEffect(() => { if (!first.current && !selected) setRoot(center ?? home); }, [center, api.centerTick, home]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (!first.current && selected) setRoot(selected); }, [api.focusTick]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (!first.current && selected && !fan.nodes.some(n => n.id === selected)) setRoot(selected); }, [selected]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { first.current = false; setHover(null); }, [root]);

  const visit = (id: number) => {
    if (id === root) { api.openPerson(id); return; }
    // Fiche ouverte : elle suit la personne mise au centre.
    if (selected) { setRoot(id); api.openPerson(id); } else api.centerOn(id);
  };

  // ---- Cadrage ----
  const frame = (animate: boolean) => {
    pz.fit(fanBounds(fan.nodes), {
      pad: desktop ? 16 : 10, maxK: 1.15, animate, setFit: true, ms: MORPH,
      inset: { top: 56, bottom: desktop ? 72 : 64, right: selected && desktop ? 470 : 0 },
    });
  };
  const frameRef = useRef(frame);
  frameRef.current = frame;
  const framed = useRef(false);
  useLayoutEffect(() => { frameRef.current(framed.current && !reduced()); framed.current = true; }, [fan, selected != null]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const c = pz.container.current;
    if (!c) return;
    let size = c.clientWidth + 'x' + c.clientHeight;
    const measure = () => setTall(c.clientHeight > c.clientWidth * 1.05);
    measure();
    const obs = new ResizeObserver(() => {
      const s = c.clientWidth + 'x' + c.clientHeight;
      if (s === size) return;
      size = s;
      measure();
      frameRef.current(false);
    });
    obs.observe(c);
    return () => obs.disconnect();
  }, [pz]);

  const { leaving, setEl } = useMorph(fan.nodes);

  // ---- Survol : le chemin jusqu'au centre s'éclaire ----
  const byKey = useMemo(() => new Map(fan.nodes.map(n => [n.key, n])), [fan]);
  const lit = useMemo(() => {
    const keys = new Set<string>();
    for (let n = hover ? byKey.get(hover) : undefined; n; n = n.parentKey ? byKey.get(n.parentKey) : undefined) keys.add(n.key);
    return keys;
  }, [hover, byKey]);
  const hovered = hover ? byKey.get(hover) : undefined;

  const describe = (n: FanNode) => {
    if (n.id === null) return { name: `${n.sex === 'M' ? 'Père' : 'Mère'} ${deName(model.byId.get(n.child!)!.short)}`, detail: 'À retrouver' };
    const p = model.byId.get(n.id)!;
    return { name: p.full, detail: [p.span, api.roleOf(p.id), n.uncertain && 'filiation à confirmer', n.more && `${n.more} ancêtre${n.more > 1 ? 's' : ''} au-delà`].filter(Boolean).join(' · ') };
  };
  const info = hovered && describe(hovered);

  const children = model.relations(root).filter(r => r.kind === 'child' && !/adopti/.test(r.label));
  // Ordre de lecture stable au clavier, et les cases qui partent dessous.
  const sectors = [...leaving.filter(n => !byKey.has(n.key)), ...fan.nodes];

  return (
    <div className="absolute inset-0 overflow-hidden">
      <div ref={pz.container} className="canvas absolute inset-0 select-none" role="application" aria-label={`Éventail des ancêtres ${deName(person.short)} : toucher une case pour la placer au centre`}>
        <div ref={pz.content} className="absolute left-0 top-0 origin-top-left will-change-transform">
          <svg className="absolute left-0 top-0 overflow-visible" width="1" height="1" onPointerLeave={() => setHover(null)}>
            {sectors.map(n => {
              const gone = leaving.includes(n), p = n.id !== null ? model.byId.get(n.id)! : null, d = describe(n);
              const label = p ? labelOf(n, [p.short, p.last, p.span]) : labelOf(n, ['?', '', '']);
              const act = () => (p ? visit(p.id) : api.openPerson(n.child!));
              return (
                <g key={n.key} data-id={p?.id} data-gen={n.gen} role="button" tabIndex={gone ? -1 : 0} aria-hidden={gone || undefined}
                  aria-label={`${d.name}${d.detail ? ', ' + d.detail : ''}`}
                  className={`sector ${p ? `branch-${p.branch}` : 'sector-gap'}`}
                  data-dim={(hover && !gone && !lit.has(n.key)) || undefined} data-lit={(hover && lit.has(n.key)) || undefined}
                  style={{ '--tone': `${Math.max(20, 58 - n.gen * 6 - (n.sex === 'F' ? 6 : 0))}%`, pointerEvents: gone ? 'none' : undefined } as React.CSSProperties}
                  onPointerEnter={e => { if (e.pointerType !== 'touch') setHover(n.key); }}
                  onFocus={e => { if (e.currentTarget.matches(':focus-visible')) setHover(n.key); }} onBlur={() => setHover(null)}
                  onClick={act} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); act(); } }}>
                  <g ref={el => setEl(n.key, el)}>
                    <path className="sector-shape" />
                    {n.more > 0 && <path className="sector-more" fill="none" stroke="var(--gold)" strokeWidth={4} strokeLinecap="round" />}
                    {n.gen > 0 && (
                      <g className="sector-label" data-dir={label.dir} textAnchor="middle">
                        {label.lines.map((l, i) => {
                          const isDates = !!p && i === label.lines.length - 1 && i > 0 && /\d/.test(l);
                          return (
                            <text key={i} y={(i - (label.lines.length - 1) / 2) * 15 + 4.5} fontSize={i === 0 ? 14 : 11.5} fontWeight={i === 0 ? 600 : 500}
                              className={i === 0 ? 'font-display' : isDates ? 'tabular' : undefined} fill={!p ? 'var(--muted)' : i === 0 ? 'var(--ink)' : 'var(--ink-2)'}>
                              {l}{i === 0 && n.uncertain ? ' ?' : ''}
                            </text>
                          );
                        })}
                      </g>
                    )}
                  </g>
                </g>
              );
            })}
          </svg>
          <div key={root} className={`fan-center branch-${person.branch} pointer-events-none absolute flex flex-col items-center justify-center text-center ${desktop ? 'gap-1' : 'gap-0.5'}`}
            style={{ left: -fan.center, top: -fan.center, width: fan.center * 2, height: fan.center * 2 }}>
            <Monogram p={person} size={desktop ? 52 : 38} />
            <span className="max-w-[84%] truncate font-display font-semibold leading-tight text-ink" style={{ fontSize: desktop ? 17 : 14 }}>{person.short}</span>
            <span className="tabular max-w-[80%] truncate text-[11px] text-ink-2">{person.span || person.last}</span>
          </div>
        </div>
      </div>

      {/* Barre du haut */}
      <div className="no-scrollbar absolute left-0 right-0 top-0 flex items-center gap-2 overflow-x-auto px-3 py-3 lg:right-auto lg:px-4">
        {modes}
        <div className="flex shrink-0 items-center gap-1 rounded-full border border-line bg-surface/85 py-0.5 pl-3.5 pr-1 text-[13px] font-medium text-ink shadow-card backdrop-blur">
          <span>{fan.known ? `${fan.known} ancêtre${fan.known > 1 ? 's' : ''} ${deName(person.short)}` : `Ancêtres ${deName(person.short)} à retrouver`}</span>
          {fan.max > 1 && (
            <>
              <span className="mx-1 h-4 w-px bg-line-2" />
              <Step label="Une génération de moins" disabled={shownDepth <= 1} onClick={() => setDepth(shownDepth - 1)}><Minus className="size-3.5" /></Step>
              <span className="tabular text-xs text-ink-2">{shownDepth} gén. sur {fan.max}</span>
              <Step label="Une génération de plus" disabled={shownDepth >= fan.max} onClick={() => setDepth(shownDepth + 1)}><Plus className="size-3.5" /></Step>
            </>
          )}
        </div>
        {children.map(c => {
          const k = model.byId.get(c.id)!;
          return (
            <button key={c.id} onClick={() => visit(c.id)} title={`Descendre vers ${k.full}`}
              className={`branch-${k.branch} flex shrink-0 items-center gap-1.5 rounded-full border border-line bg-surface/85 px-3 py-1.5 text-[13px] font-medium text-ink-2 shadow-card backdrop-blur transition hover:text-ink`}>
              <ArrowDown className="size-3.5" style={{ color: 'var(--b)' }} />{k.short}
            </button>
          );
        })}
      </div>

      {/* Personne survolée */}
      {info && (
        <div className="pointer-events-none absolute bottom-20 left-4 max-w-xs rounded-2xl border border-line bg-surface/95 px-4 py-3 shadow-float backdrop-blur" aria-hidden>
          <p className="font-display text-[17px] font-semibold leading-tight text-ink">{info.name}</p>
          {info.detail && <p className="tabular mt-1 text-[12.5px] text-ink-2">{info.detail}</p>}
        </div>
      )}

      <div className={`absolute flex items-center gap-0.5 rounded-full border border-line bg-surface/90 p-1 shadow-float backdrop-blur ${desktop ? 'bottom-5 left-1/2 -translate-x-1/2' : 'bottom-3 right-3'}`}>
        <Ctl label="Dézoomer" onClick={() => pz.zoomAt(1 / 1.3, undefined, undefined, true)}><Minus className="size-4" /></Ctl>
        <Ctl label="Zoomer" onClick={() => pz.zoomAt(1.3, undefined, undefined, true)}><Plus className="size-4" /></Ctl>
        <span className="mx-0.5 h-5 w-px bg-line" />
        <Ctl label="Tout afficher" onClick={() => frame(true)}><Maximize2 className="size-4" /></Ctl>
        <Ctl label={`Centrer sur ${model.byId.get(home)!.short}`} onClick={() => visit(home)}><Crosshair className="size-4" /></Ctl>
      </div>
    </div>
  );
}

/** Anime le passage d'un éventail à l'autre : les cases communes glissent, les nouvelles s'ouvrent, les autres s'effacent. */
function useMorph(nodes: FanNode[]) {
  const els = useRef(new Map<string, SVGGElement>());
  const drawn = useRef(new Map<string, Sector>());
  const previous = useRef<FanNode[]>([]);
  const [leaving, setLeaving] = useState<FanNode[]>([]);
  const raf = useRef(0);

  const paint = (key: string, s: Sector, opacity: number, text: number) => {
    const g = els.current.get(key);
    drawn.current.set(key, s);
    if (!g) return;
    g.style.opacity = String(opacity);
    g.querySelector('.sector-shape')!.setAttribute('d', sectorPath(s));
    const more = g.querySelector('.sector-more');
    if (more) {
      const inset = Math.min(0.02, (s.a1 - s.a0) / 6), p = pointAt(s.a0 + inset, s.r1 + 5), q = pointAt(s.a1 - inset, s.r1 + 5);
      more.setAttribute('d', `M${p.x} ${p.y}A${s.r1 + 5} ${s.r1 + 5} 0 ${s.a1 - s.a0 > Math.PI ? 1 : 0} 1 ${q.x} ${q.y}`);
    }
    const label = g.querySelector<SVGGElement>('.sector-label');
    if (!label) return;
    const a = (s.a0 + s.a1) / 2, c = pointAt(a, (s.r0 + s.r1) / 2), deg = a * 180 / Math.PI;
    // Toujours à l'endroit : on retourne le texte dans la moitié basse, ou du côté gauche.
    const turn = label.dataset.dir === 'radial' ? (a >= 0 ? deg - 90 : deg + 90) : Math.abs(deg) > 90 ? deg + 180 : deg;
    label.setAttribute('transform', `translate(${c.x} ${c.y}) rotate(${turn.toFixed(2)})`);
    label.style.opacity = String(text);
  };

  useLayoutEffect(() => {
    cancelAnimationFrame(raf.current);
    const from = new Map(drawn.current), keys = new Set(nodes.map(n => n.key));
    const gone = previous.current.filter(n => !keys.has(n.key));
    previous.current = nodes;
    drawn.current = new Map();
    const draw = (t: number) => {
      const e = easeInOut(t);
      for (const n of nodes) {
        const mid = (n.a0 + n.a1) / 2, old = from.get(n.key);
        // Une case nouvelle s'ouvre depuis son milieu, les premières générations d'abord.
        const open = easeInOut(clamp((t * 1.5 - n.gen * 0.07)));
        if (old) paint(n.key, blend(old, n, e), 1, clamp(t * 2.5 - 1.5));
        else paint(n.key, blend({ a0: mid, a1: mid, r0: n.r0, r1: n.r0 }, n, open), open, clamp(t * 2.5 - 1.5));
      }
      for (const n of gone) { const old = from.get(n.key); if (old) paint(n.key, old, clamp(1 - t * 3), 0); }
    };
    setLeaving(gone);
    if (reduced()) { draw(1); setLeaving([]); return; }
    const t0 = performance.now();
    draw(0);
    const step = (now: number) => {
      const t = clamp((now - t0) / MORPH);
      draw(t);
      if (t < 1) raf.current = requestAnimationFrame(step); else { for (const n of gone) drawn.current.delete(n.key); setLeaving([]); }
    };
    raf.current = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf.current);
  }, [nodes]); // eslint-disable-line react-hooks/exhaustive-deps

  return { leaving, setEl: (key: string, el: SVGGElement | null) => { if (el) els.current.set(key, el); else els.current.delete(key); } };
}
