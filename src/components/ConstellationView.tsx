import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Crosshair, Info, Maximize2, Minus, Plus } from 'lucide-react';
import type { AppApi } from '../App';
import { ROOT } from '../lib/tree';
import { COOL, figures, pathBetween, settle, skyOf, tick } from '../lib/constellation';
import { branchShort } from '../lib/kinship';
import { usePanZoom, type View } from '../lib/usePanZoom';
import { DISPLAY, LegendBox, LifeCard, SANS, clamp, labeler, nearestIn, reduced, underCard, useCanvas, type Draw } from './CanvasParts';
import { Ctl } from './ui';

const BLOOM = 1700;
const easeOut = (t: number) => 1 - Math.pow(1 - t, 3);
/** Poussière d'étoiles du fond : toujours la même. */
const DUST = Array.from({ length: 240 }, (_, i) => {
  const r = (n: number) => { const v = Math.sin(i * 127.1 + n * 311.7) * 43758.5453; return v - Math.floor(v); };
  return { x: r(1), y: r(2), s: 0.4 + r(3) * 0.8, a: 0.12 + r(4) * 0.35, d: 0.04 + r(5) * 0.1 };
});

/** Halo d'une couleur, dessiné une fois puis tamponné. */
const halos = new Map<string, HTMLCanvasElement>();
function halo(color: string) {
  let c = halos.get(color);
  if (c) return c;
  c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!, r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  for (const [at, a] of [[0, 0.9], [0.18, 0.5], [0.45, 0.14], [1, 0]]) r.addColorStop(at, `rgba(255,255,255,${a})`);
  g.fillStyle = r;
  g.fillRect(0, 0, 64, 64);
  g.globalCompositeOperation = 'source-in';
  g.fillStyle = color;
  g.fillRect(0, 0, 64, 64);
  halos.set(color, c);
  return c;
}

/** Ciel de la famille : une étoile par personne, un fil par lien. On attrape une étoile, sa famille suit. */
export function ConstellationView({ api, modes }: { api: AppApi; modes: React.ReactNode }) {
  const { model, desktop, selected, center } = api;
  const home = api.me ?? ROOT;
  const [picked, setPicked] = useState<number | null>(null);
  const [hover, setHover] = useState<number | null>(null);
  const [legend, setLegend] = useState(false);
  const [hint, setHint] = useState(true);

  // Le ciel prend la forme de l'écran où il s'ouvre.
  const [wide] = useState(() => clamp(innerWidth / Math.max(1, innerHeight - 110), 0.55, 1.75));
  const sky = useMemo(() => settle(skyOf(model, home), wide), [model, home, wide]);
  const names = useMemo(() => figures(model, sky), [model, sky]);
  const people = useMemo(() => sky.ids.map(i => model.byId.get(i)!), [model, sky]);
  const couples = useMemo(() => new Set(sky.hubs.flatMap((h, n) => { const f = model.families.find(f => f.id === h)!; return f.parent1 && f.parent2 && !f.adoption ? [sky.ids.length + n] : []; })), [model, sky]);
  const reach = useMemo(() => Math.max(1, ...sky.ids.map((_, i) => Math.hypot(sky.x[i], sky.y[i]))), [sky]);

  // ---- Fil jusqu'à soi, et proches de la personne désignée ----
  const focus = hover ?? picked ?? selected;
  const path = useMemo(() => (focus && focus !== home ? pathBetween(sky, home, focus) : []), [sky, home, focus]);
  const lit = useMemo(() => {
    if (!focus) return null;
    const i = sky.index.get(focus)!, out = new Set([i, ...path]);
    const mine = new Set(sky.links.flatMap(l => (l.a === i ? [l.b] : l.b === i ? [l.a] : [])));
    for (const l of sky.links) if (mine.has(l.b)) out.add(l.a).add(l.b);
    for (const h of mine) out.add(h);
    return out;
  }, [sky, focus, path]);

  const view = useRef<View>({ x: 0, y: 0, k: 1 });
  const bloom = useRef(reduced() ? 1 : 0);
  /** Position d'une étoile : au lever du ciel, tout s'ouvre depuis le centre. */
  const at = (i: number) => {
    const b = bloom.current, d = Math.hypot(sky.x[i], sky.y[i]) / reach;
    const e = b >= 1 ? 1 : easeOut(clamp(b * 1.5 - d * 0.5));
    return { x: view.current.x + sky.x[i] * e * view.current.k, y: view.current.y + sky.y[i] * e * view.current.k };
  };

  const draw: Draw = (g, w, h, ink) => {
    const { k, x: vx, y: vy } = view.current, N = sky.ids.length, soft = clamp(bloom.current * 1.4);
    const bg = g.createRadialGradient(w / 2, h * 0.45, 0, w / 2, h * 0.45, Math.max(w, h) * 0.75);
    bg.addColorStop(0, ink['paper-2']); bg.addColorStop(1, ink.paper);
    g.fillStyle = bg;
    g.fillRect(0, 0, w, h);
    g.fillStyle = ink.ink;
    const wrap = (v: number, m: number) => ((v % m) + m) % m;
    for (const s of DUST) { g.globalAlpha = s.a; g.fillRect(wrap(s.x * w + vx * s.d, w), wrap(s.y * h + vy * s.d, h), s.s, s.s); }

    const p = Array.from({ length: sky.x.length }, (_, i) => at(i));
    const on = (i: number) => !lit || lit.has(i);
    // ---- Fils ----
    g.lineCap = 'round';
    for (const l of sky.links) {
      const a = p[l.a], b = p[l.b], both = on(l.a) && on(l.b);
      g.globalAlpha = soft * (both ? (l.kind === 'parent' ? 0.75 : 0.6) : 0.1);
      g.strokeStyle = l.kind === 'adoption' ? ink.wine : l.kind === 'acte' ? ink.muted : l.kind === 'parent' ? ink.gold : ink[people[l.a].branch];
      g.lineWidth = clamp(1.3 * Math.sqrt(k), 0.6, 2.2);
      g.setLineDash(l.kind === 'adoption' ? [6, 5] : l.kind === 'probable' || l.kind === 'acte' ? [1, 5] : []);
      g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.stroke();
    }
    g.setLineDash([]);
    if (path.length > 1) {
      g.lineJoin = 'round';
      g.strokeStyle = ink.gold;
      for (const [width, alpha] of [[9, 0.18], [2.6, 1]]) {
        g.globalAlpha = alpha; g.lineWidth = width;
        g.beginPath(); path.forEach((i, n) => (n ? g.lineTo(p[i].x, p[i].y) : g.moveTo(p[i].x, p[i].y))); g.stroke();
      }
    }
    g.fillStyle = ink.gold;
    for (const i of couples) { g.globalAlpha = soft * (on(i) ? 0.9 : 0.15); g.beginPath(); g.arc(p[i].x, p[i].y, clamp(1.7 * Math.sqrt(k), 0.9, 3), 0, 7); g.fill(); }

    // ---- Noms de famille, tant qu'on voit le ciel de loin ----
    const write = labeler(g, ink.paper);
    const far = clamp((1.15 - k) / 0.45) * soft * (lit ? 0.25 : 1);
    const hm = sky.index.get(home)!;
    const radius = (i: number) => (1.5 + Math.sqrt(sky.degree[i] + 1) * 0.75) * clamp(Math.sqrt(k), 0.65, 2);

    // ---- Étoiles ----
    g.globalCompositeOperation = 'lighter';
    for (let i = 0; i < N; i++) {
      const r = radius(i) * 5;
      if (p[i].x < -r || p[i].x > w + r || p[i].y < -r || p[i].y > h + r) continue;
      g.globalAlpha = soft * (on(i) ? 0.8 : 0.12);
      g.drawImage(halo(ink[people[i].branch]), p[i].x - r, p[i].y - r, r * 2, r * 2);
    }
    g.globalCompositeOperation = 'source-over';
    for (let i = 0; i < N; i++) {
      g.globalAlpha = soft * (on(i) ? 1 : 0.22);
      g.fillStyle = ink[people[i].branch];
      g.beginPath(); g.arc(p[i].x, p[i].y, radius(i), 0, 7); g.fill();
      g.fillStyle = ink.ink;
      g.beginPath(); g.arc(p[i].x, p[i].y, radius(i) * 0.5, 0, 7); g.fill();
    }
    g.globalAlpha = 1;
    for (const [i, color] of [[hm, ink.gold], ...(focus ? [[sky.index.get(focus)!, ink.ink]] : [])] as [number, string][]) {
      g.strokeStyle = color; g.lineWidth = 1.6;
      g.beginPath(); g.arc(p[i].x, p[i].y, radius(i) + 5, 0, 7); g.stroke();
    }

    // ---- Prénoms ----
    const tag = (i: number, force = false, strong = false) => write(people[i].short, p[i].x, p[i].y + radius(i) + (strong ? 15 : 11), {
      color: on(i) ? ink.ink : ink.muted, font: `${strong ? 650 : 520} ${strong ? 14 : 12}px ${SANS}`, size: strong ? 14 : 12, align: 'center', force, pad: 1, alpha: soft * (on(i) ? 1 : 0.4),
    });
    if (focus) tag(sky.index.get(focus)!, true, true);
    if (home !== focus) write(api.me ? 'Vous' : people[hm].short, p[hm].x, p[hm].y - radius(hm) - 14, { color: ink.gold, font: `650 13px ${SANS}`, size: 13, align: 'center', force: true, alpha: soft });
    for (const i of path) if (i < N && i !== hm) tag(i);
    const title = () => { if (far > 0.05) for (const f of names) {
      const n = f.members.length, size = clamp(11 + Math.sqrt(n) * 2.6, 14, 27) * (desktop ? 1 : 0.8);
      const cx = f.members.reduce((t, i) => t + p[i].x, 0) / n, cy = f.members.reduce((t, i) => t + p[i].y, 0) / n;
      write(f.name, cx, cy, { color: ink.ink, font: `italic 560 ${size}px ${DISPLAY}`, size, align: 'center', alpha: far * 0.92, pad: 2 });
    } };
    if (k <= 0.62) title();
    if (lit) for (const i of lit) if (i < N && i !== hm) tag(i);
    if (k > 0.62) for (const i of order) if (p[i].x > -40 && p[i].x < w + 40 && p[i].y > -20 && p[i].y < h + 20 && (!lit || !lit.has(i))) tag(i);
    if (k > 0.62) title(); // de près, les prénoms passent avant
  };
  const order = useMemo(() => sky.ids.map((_, i) => i).sort((a, b) => sky.degree[b] - sky.degree[a]), [sky]);
  const { ref, paint } = useCanvas(draw);

  // ---- Mouvement ----
  const alpha = useRef(0), held = useRef<{ i: number; x: number; y: number } | null>(null), loop = useRef(0);
  const run = () => {
    if (loop.current) return;
    let last = performance.now();
    const step = (n: number) => {
      bloom.current = Math.min(1, bloom.current + (n - last) / BLOOM);
      last = n;
      if (held.current) alpha.current = Math.max(alpha.current, 0.35);
      if (alpha.current > 0.006) { tick(sky, alpha.current, held.current, wide); alpha.current *= COOL; }
      paint();
      loop.current = bloom.current < 1 || held.current || alpha.current > 0.006 ? requestAnimationFrame(step) : 0;
    };
    loop.current = requestAnimationFrame(step);
  };
  useEffect(() => { run(); return () => { cancelAnimationFrame(loop.current); loop.current = 0; }; }, [sky]); // eslint-disable-line react-hooks/exhaustive-deps

  const hit = (q: { x: number; y: number }, r: number) => {
    let best = -1, d = r;
    for (let i = 0; i < sky.ids.length; i++) { const p = at(i), e = Math.hypot(p.x - q.x, p.y - q.y); if (e < d) { d = e; best = i; } }
    return best;
  };
  const pz = usePanZoom<HTMLDivElement, HTMLDivElement>({
    min: 0.7, max: 9,
    onChange: v => { view.current = v; paint(); },
    grab: (q, e) => {
      // Au doigt et de loin, les étoiles sont trop serrées : on déplace le ciel.
      if (e.pointerType !== 'mouse' && view.current.k < 0.6) return null;
      const i = hit(q, e.pointerType === 'mouse' ? 13 : 20);
      if (i < 0) return null;
      const put = (to: { x: number; y: number }) => { held.current = { i, x: (to.x - view.current.x) / view.current.k, y: (to.y - view.current.y) / view.current.k }; };
      return { move: to => { bloom.current = 1; put(to); run(); }, end: () => { held.current = null; } };
    },
  });
  const local = (e: { clientX: number; clientY: number }) => { const r = pz.container.current!.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };

  // ---- Cadrage ----
  const frame = (animate: boolean) => {
    let [l, t, r, b] = [0, 0, 0, 0];
    for (let i = 0; i < sky.ids.length; i++) { l = Math.min(l, sky.x[i]); r = Math.max(r, sky.x[i]); t = Math.min(t, sky.y[i]); b = Math.max(b, sky.y[i]); }
    pz.fit({ left: l, right: r, top: t, bottom: b }, { pad: desktop ? 34 : 18, maxK: 1, animate, setFit: true, inset: { top: 44, bottom: desktop ? 56 : 100, right: selected && desktop ? 470 : 0 }, ms: 700 });
  };
  const goTo = (id: number) => {
    const i = sky.index.get(id), c = pz.container.current;
    if (i == null || !c) return;
    const k = Math.max(pz.view.current.k, desktop ? 0.95 : 0.8), cx = (c.clientWidth - (api.selected && desktop ? 470 : 0)) / 2, cy = c.clientHeight * (api.selected && !desktop ? 0.24 : desktop ? 0.5 : 0.4);
    const to = { k, x: cx - sky.x[i] * k, y: cy - sky.y[i] * k };
    if (reduced()) { pz.view.current = to; pz.apply(); } else pz.animateTo(to, 700);
  };
  const latest = useRef({ frame, goTo });
  latest.current = { frame, goTo };
  const seen = useRef({ focus: api.focusTick, center: api.centerTick, selected });
  useLayoutEffect(() => { latest.current.frame(false); if (selected) latest.current.goTo(selected); }, [sky]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const was = seen.current;
    seen.current = { focus: api.focusTick, center: api.centerTick, selected };
    if (selected && (selected !== was.selected || api.focusTick !== was.focus)) latest.current.goTo(selected);
    // Fiche refermée : son étoile reste désignée.
    else if (!selected && was.selected) setPicked(was.selected);
    else if (center && api.centerTick !== was.center) { setPicked(center); latest.current.goTo(center); }
  }, [selected, api.focusTick, center, api.centerTick]);
  useEffect(() => {
    const on = () => latest.current.frame(false);
    addEventListener('resize', on);
    return () => removeEventListener('resize', on);
  }, []);

  const choose = (id: number | null) => {
    setHover(null);
    if (id && selected) { api.openPerson(id); return; }
    setPicked(id);
    const c = pz.container.current, i = id && sky.index.get(id);
    if (!c || i == null || !id || !underCard(at(i), c, desktop)) return;
    // L'étoile passerait sous la carte : on remonte le ciel, avec tout le fil jusqu'à soi.
    const line = pathBetween(sky, home, id), all = line.length ? line : [i], xs = all.map(j => sky.x[j]), ys = all.map(j => sky.y[j]);
    pz.fit({ left: Math.min(...xs) - 30, right: Math.max(...xs) + 30, top: Math.min(...ys) - 30, bottom: Math.max(...ys) + 30 },
      { pad: 14, maxK: Math.max(view.current.k, 0.3), animate: !reduced(), inset: { top: 56, bottom: desktop ? 210 : 300, right: 0 } });
  };
  const shown = hover ?? picked;
  const card = !selected && shown ? model.byId.get(shown)! : null;
  const via = path.filter(i => i < sky.ids.length).slice(1, -1).map(i => people[i].short);
  const who = api.me ? 'vous' : model.byId.get(home)!.short;

  return (
    <div data-theme="dark" className="absolute inset-0 overflow-hidden bg-paper text-ink">
      <div ref={pz.container} role="application" tabIndex={0} aria-label="Constellation de la famille : glisser pour se déplacer, pincer ou molette pour zoomer, flèches pour passer d’une étoile à l’autre, Entrée pour ouvrir la fiche"
        className="absolute inset-0 cursor-grab touch-none select-none outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-core data-[dragging]:cursor-grabbing"
        style={{ cursor: hover ? 'pointer' : undefined }}
        onPointerDown={() => setHint(false)} onWheel={() => setHint(false)}
        onPointerMove={e => { if (e.pointerType !== 'mouse' || e.buttons) return; const i = hit(local(e), 13); setHover(i < 0 ? null : sky.ids[i]); }}
        onPointerLeave={() => setHover(null)}
        onClick={e => { const i = hit(local(e), (e.nativeEvent as PointerEvent).pointerType === 'mouse' ? 13 : 22); choose(i < 0 ? null : sky.ids[i]); }}
        onKeyDown={e => {
          if (e.key === 'Enter') { api.openPerson(focus ?? home); return; }
          if (e.key === 'Escape') { setPicked(null); return; }
          if (!e.key.startsWith('Arrow')) return;
          e.preventDefault();
          const all = sky.ids.map((id, i) => ({ id, x: sky.x[i], y: sky.y[i] })), from = all[sky.index.get(focus ?? home)!];
          const to = focus ? nearestIn(from, all, e.key) : from;
          if (to) { choose(to.id); if (!selected) goTo(to.id); }
        }}>
        <canvas ref={ref} className="absolute inset-0 size-full" />
      </div>

      <div className="no-scrollbar pointer-events-none absolute left-0 right-0 top-0 flex items-center gap-2 overflow-x-auto px-3 py-3 *:pointer-events-auto lg:px-4">{modes}</div>

      {card && (
        <LifeCard api={api} p={card} pinned={!hover || hover === picked} onClose={() => setPicked(null)}
          actions={card.id !== home && <button onClick={() => goTo(home)} className="rounded-full border border-line px-3.5 py-1.5 text-[13px] font-medium text-ink-2 transition hover:text-ink">Revenir à {who}</button>}>
          {card.id !== home && (path.length ? via.length > 0 && <p>Le fil jusqu’à {who} passe par {via.slice(0, 6).reverse().join(', ')}{via.length > 6 ? ` et ${via.length - 6} autres` : ''}.</p> : <p>Aucun lien établi avec {who}.</p>)}
        </LifeCard>
      )}
      {hint && !card && !selected && !legend && (
        <p className="pointer-events-none absolute bottom-[68px] left-4 right-4 text-[12.5px] text-muted lg:bottom-7 lg:left-5 lg:right-auto lg:max-w-[340px]">{people.length} étoiles. Touchez-en une pour voir le fil qui la relie {api.me ? 'à vous' : 'à ' + who}{desktop ? ', ou attrapez-la : sa famille suit.' : '.'}</p>
      )}

      <div className="absolute bottom-3 right-3 flex items-center gap-0.5 rounded-full border border-line bg-surface/90 p-1 shadow-float backdrop-blur lg:bottom-5 lg:left-1/2 lg:right-auto lg:-translate-x-1/2">
        <Ctl label="Dézoomer" onClick={() => pz.zoomAt(1 / 1.4, undefined, undefined, true)}><Minus className="size-4" /></Ctl>
        <Ctl label="Zoomer" onClick={() => pz.zoomAt(1.4, undefined, undefined, true)}><Plus className="size-4" /></Ctl>
        <span className="mx-0.5 h-5 w-px bg-line" />
        <Ctl label="Tout afficher" onClick={() => { setPicked(null); frame(true); }}><Maximize2 className="size-4" /></Ctl>
        <Ctl label={`Aller à ${model.byId.get(home)!.short}`} onClick={() => { setHint(false); goTo(home); }}><Crosshair className="size-4" /></Ctl>
        <Ctl label="Légende" onClick={() => setLegend(l => !l)} active={legend}><Info className="size-4" /></Ctl>
      </div>
      {legend && (
        <LegendBox onClose={() => setLegend(false)}>
          <ul className="grid grid-cols-2 gap-1.5">
            {(['core', 'pat', 'mat', 'conj', 'other'] as const).map(b => <li key={b} className={`branch-${b} flex items-center gap-2`}><span className="size-2.5 shrink-0 rounded-full bg-[var(--b)]" />{branchShort(api.model, api.me, b)}</li>)}
          </ul>
          <ul className="mt-3 space-y-1.5 border-t border-line pt-3">
            <li>Point doré : un couple. Ses enfants partent de là.</li>
            <li>Une étoile est d’autant plus grosse que la personne a de proches connus.</li>
            <li>Fil en pointillé : filiation à confirmer, ou personne seulement citée dans un acte.</li>
            <li>Tirets rouges : adoption.</li>
          </ul>
        </LegendBox>
      )}
    </div>
  );
}
