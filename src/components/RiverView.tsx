import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Crosshair, Info, Maximize2, Minus, Plus } from 'lucide-react';
import type { AppApi } from '../App';
import { ROOT } from '../lib/tree';
import { branchShort, deName } from '../lib/kinship';
import { elders, riverOf, spansOf, yAt, type Thread } from '../lib/river';
import { usePanZoom, type View } from '../lib/usePanZoom';
import { DISPLAY, LegendBox, LifeCard, SANS, clamp, labeler, nearestIn, reduced, underCard, useCanvas, type Draw } from './CanvasParts';
import { Ctl } from './ui';

const FLOW = 1900;
const Y = 12; // pixels par fil, à l'échelle 1
const NOW = new Date().getFullYear() + 0.98;
const TOP = 58, AXIS = 26; // barre du haut, puis règle des années
const WARS: [number, number, string][] = [[1870.5, 1871.1, '1870'], [1914.6, 1918.9, '14–18'], [1939.7, 1945.4, '39–45']];
const ELDERS = ['', '', 'grand-parent', 'arrière-grand-parent', 'arrière-arrière-grand-parent'];
const plural = (l: string, n: number) => (n > 1 ? l + 's' : l);

/** Chaque vie est un fil posé sur les années ; les fils se rejoignent au mariage, les enfants naissent dans le courant. */
export function RiverView({ api, padRight, modes }: { api: AppApi; padRight: boolean; modes: React.ReactNode }) {
  const { model, desktop, selected } = api;
  const home = api.me ?? ROOT;
  const [subject, setSubject] = useState(selected ?? home);
  const [all, setAll] = useState(false);
  const [picked, setPicked] = useState<number | null>(null);
  const [hover, setHover] = useState<number | null>(null);
  const [legend, setLegend] = useState(false);

  const river = useMemo(() => riverOf(model, all ? model.people.map(p => p.id) : model.lineage(subject), subject, NOW), [model, subject, all]);
  // Pixels par année : la rivière prend les proportions de l'écran, pour que tout y tienne sans se tasser.
  const [ratio] = useState(() => innerWidth / Math.max(1, innerHeight - 210));
  const X = Y * clamp((desktop ? ratio : 1.3) * (river.bottom - river.top + 5) / (NOW - river.start + 8), 0.45, 2.7);
  const lives = useMemo(() => spansOf(model, NOW), [model]);
  const byId = useMemo(() => new Map(river.threads.map(t => [t.id, t])), [river]);
  // Une fiche ouverte hors de la rivière montrée : on passe à sa lignée.
  useEffect(() => { if (selected && !byId.has(selected) && lives.has(selected)) { setSubject(selected); setAll(false); } }, [selected]); // eslint-disable-line react-hooks/exhaustive-deps

  const focus = hover ?? picked ?? selected;
  const lit = useMemo(() => (focus && byId.has(focus) ? model.lineage(focus) : null), [model, focus, byId]);
  // Les noms de la lignée directe passent avant les autres.
  const order = useMemo(() => {
    const own = model.lineage(subject);
    return [...river.threads].sort((a, b) => +own.has(b.id) - +own.has(a.id) || b.to - b.from - a.to + a.from);
  }, [river, model, subject]);

  const view = useRef<View>({ x: 0, y: 0, k: 1 });
  const flow = useRef(reduced() ? 1 : 0);
  const cursor = useRef<number | null>(null);
  const pill = useRef<HTMLDivElement>(null);
  const sx = (t: number) => view.current.x + (t - river.start) * X * view.current.k;
  const sy = (y: number) => view.current.y + (y - river.top) * Y * view.current.k;
  const yearAt = (x: number) => river.start + (x - view.current.x) / view.current.k / X;

  const trace = (g: CanvasRenderingContext2D, t: Thread) => {
    g.beginPath();
    t.legs.forEach((l, i) => {
      const x = sx(l.from), y = sy(l.y), a = t.legs[i - 1];
      if (!a) g.moveTo(x, y);
      else { const x0 = sx(a.to), m = (x0 + x) / 2; g.bezierCurveTo(m, sy(a.y), m, y, x, y); }
      g.lineTo(sx(l.to), y);
    });
  };

  const draw: Draw = (g, w, h, ink) => {
    const { k } = view.current, step = Y * k, thick = clamp(step * 0.36, 1.3, 7);
    // ---- Règle des années ----
    const gap = [10, 25, 50, 100].find(n => n * X * k > (desktop ? 78 : 58)) ?? 100;
    const y0 = TOP + AXIS;
    g.textAlign = 'center'; g.textBaseline = 'middle';
    for (const [a, b, name] of WARS) {
      const x = sx(a), wide = Math.max(2, sx(b) - x);
      g.fillStyle = ink.wine; g.globalAlpha = 0.09; g.fillRect(x, y0, wide, h);
      if (wide > 9) { g.globalAlpha = 0.8; g.font = `600 11px ${SANS}`; g.fillText(name, x + wide / 2, y0 + 12); }
    }
    for (let y = Math.ceil(river.start / gap) * gap; y <= NOW + 1; y += gap) { g.globalAlpha = 0.6; g.fillStyle = ink.line; g.fillRect(Math.round(sx(y)), y0, 1, h); }
    g.globalAlpha = 1;
    g.strokeStyle = ink.gold; g.lineWidth = 1; g.setLineDash([3, 4]);
    g.beginPath(); g.moveTo(sx(NOW), y0); g.lineTo(sx(NOW), h); g.stroke(); g.setLineDash([]);

    // La rivière coule des plus anciens vers aujourd'hui.
    const front = flow.current >= 1 ? w : Math.max(0, sx(river.start)) + (Math.min(w, sx(NOW) + 20) - Math.max(0, sx(river.start))) * (1 - Math.pow(1 - flow.current, 2));
    g.save();
    g.beginPath(); g.rect(0, y0, front, h - y0); g.clip();
    const seen = river.threads.filter(t => { if (sx(t.to) < -20 || sx(t.from) > w + 20) return false; const ys = t.legs.map(l => sy(l.y)); return Math.max(...ys) > y0 - 30 && Math.min(...ys) < h + 30; });
    const color = (t: Thread) => ink[model.byId.get(t.id)!.branch];
    const on = (id: number) => !lit || lit.has(id);

    // ---- L'eau : un courant large et pâle sous les fils d'une même famille ----
    g.lineCap = 'round'; g.lineJoin = 'round';
    for (const t of seen) { g.globalAlpha = on(t.id) ? 0.1 : 0.03; g.strokeStyle = color(t); g.lineWidth = Math.max(4, step * 1.9); trace(g, t); g.stroke(); }

    // ---- Les vies ----
    for (const t of [...seen].sort((a, b) => +on(a.id) - +on(b.id))) {
      const c = color(t), x0 = sx(t.from), x1 = sx(t.to), len = Math.max(1, x1 - x0);
      g.globalAlpha = on(t.id) ? 1 : 0.16;
      g.lineCap = 'butt';
      g.lineWidth = t.id === focus ? thick * 1.7 : thick;
      if (t.fromSure && (t.toSure || t.living)) g.strokeStyle = c;
      else {
        // Bout estimé : le fil s'efface au lieu de s'arrêter net.
        const fade = g.createLinearGradient(x0, 0, x1, 0), f = Math.min(0.45, 14 * X * k / len), none = clear(c);
        fade.addColorStop(0, t.fromSure ? c : none); fade.addColorStop(f, c); fade.addColorStop(1 - f, c); fade.addColorStop(1, t.toSure || t.living ? c : none);
        g.strokeStyle = fade;
      }
      g.setLineDash(t.guess ? [thick * 1.6, thick * 1.4] : []);
      trace(g, t); g.stroke();
      g.setLineDash([]);
      g.fillStyle = c;
      const end = sy(t.legs.at(-1)!.y);
      if (t.toSure) { g.beginPath(); g.arc(x1, end, thick * 0.95, 0, 7); g.fill(); }
      else if (t.living) { g.beginPath(); g.moveTo(x1, end - thick * 1.1); g.lineTo(x1 + thick * 1.8, end); g.lineTo(x1, end + thick * 1.1); g.fill(); }
    }
    // ---- Mariages ----
    if (step > 3) for (const u of river.unions) {
      const x = sx(u.t), y = sy(u.y), r = clamp(step * 0.42, 2, 6.5);
      if (x < -9 || x > w + 9 || y < y0 - 9 || y > h + 9) continue;
      g.globalAlpha = on(u.ids[0]) && on(u.ids[1]) ? 1 : 0.18;
      g.fillStyle = ink.paper; g.strokeStyle = ink.gold; g.lineWidth = clamp(r * 0.36, 1, 2);
      g.setLineDash(u.sure ? [] : [1.8, 1.8]);
      g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); g.stroke();
      g.setLineDash([]);
      if (u.end) { const e = sx(u.end); g.strokeStyle = ink.wine; g.beginPath(); g.moveTo(e - r * 0.6, y + r); g.lineTo(e + r * 0.6, y - r); g.stroke(); }
    }

    // ---- Noms : posés au début du fil, ou au bord de l'écran quand il a commencé avant ----
    const write = labeler(g, ink.paper);
    const size = clamp(step * 0.95, 11.5, 15);
    const name = (t: Thread, force = false) => {
      const p = model.byId.get(t.id)!, strong = t.id === focus || t.id === subject;
      // Après le petit virage de la naissance, là où le fil est droit et à l'écran.
      const born = t.legs[0].from === t.legs[0].to ? t.legs[1].from : t.from, last = Math.min(sx(t.to) - 14, w - 20);
      let x = Math.max(sx(born) + 6, 8), y = yAt(t, yearAt(x + 14));
      while (y != null && x < last && (sy(y) < y0 + 12 || sy(y) > h - 8)) { x += 30; y = yAt(t, yearAt(x + 14)); }
      if (y == null || x > last) return;
      const text = p.short + (step > 9 || force || strong ? ' ' + p.last : '');
      // Sur un fil assez épais, le nom s'écrit au-dessus ; sinon il le recouvre.
      write(text, x, sy(y) - (step > 15 ? thick / 2 + size * 0.55 : 0), { color: on(t.id) ? (strong ? ink.ink : ink['ink-2']) : ink.muted, font: `${strong ? 680 : 560} ${strong ? size + 1 : size}px ${SANS}`, size, force, pad: 0, alpha: on(t.id) ? 1 : 0.35 });
    };
    if (focus && byId.has(focus)) name(byId.get(focus)!, true);
    if (byId.has(subject) && subject !== focus) name(byId.get(subject)!, true);
    if (lit) for (const t of order) if (lit.has(t.id) && t.id !== focus && t.id !== subject) name(t);
    for (const t of order) if (!lit?.has(t.id) && t.id !== subject) name(t);
    g.restore();
    g.globalAlpha = 1;

    // ---- Années ----
    const back = g.createLinearGradient(0, 0, 0, y0 + 10);
    back.addColorStop(0, ink.paper); back.addColorStop(0.88, ink.paper); back.addColorStop(1, clear(ink.paper));
    g.fillStyle = back; g.fillRect(0, 0, w, y0 + 10);
    g.fillStyle = ink['ink-2']; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `italic 560 15px ${DISPLAY}`;
    for (let y = Math.ceil(river.start / gap) * gap; y <= NOW + 1; y += gap) if (sx(NOW) - sx(y) > 78) g.fillText(String(y), sx(y), TOP + AXIS / 2);
    g.fillStyle = ink.gold;
    if (sx(NOW) < w + 30) g.fillText(desktop ? 'aujourd’hui' : String(Math.floor(NOW)), Math.min(sx(NOW), w - (desktop ? 50 : 22)), TOP + AXIS / 2);
    if (cursor.current != null) { g.globalAlpha = 0.45; g.fillStyle = ink.ink; g.fillRect(Math.round(sx(cursor.current)), y0, 1, h); g.globalAlpha = 1; }
  };
  const { ref, paint } = useCanvas(draw);

  // ---- L'eau arrive ----
  useEffect(() => {
    if (reduced()) return;
    flow.current = 0;
    let raf = 0;
    const t0 = performance.now();
    const step = (n: number) => { flow.current = clamp((n - t0) / FLOW); paint(); if (flow.current < 1) raf = requestAnimationFrame(step); };
    raf = requestAnimationFrame(step);
    return () => { cancelAnimationFrame(raf); flow.current = 1; };
  }, [river, paint]);

  const pz = usePanZoom<HTMLDivElement, HTMLDivElement>({ min: 0.8, max: 14, doubleTap: undefined, onChange: v => { view.current = v; paint(); } });
  const local = (e: { clientX: number; clientY: number }) => { const r = pz.container.current!.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  const hit = (q: { x: number; y: number }, r: number) => {
    let best: number | null = null, d = r;
    const t = yearAt(q.x);
    for (const l of river.threads) { const y = yAt(l, t); if (y == null) continue; const e = Math.abs(sy(y) - q.y); if (e < d) { d = e; best = l.id; } }
    return best;
  };
  /** Trait de l'année sous la souris, et nombre de vies en cours. */
  const point = (x: number | null) => {
    const t = x == null ? null : yearAt(x), ok = t != null && t >= river.start && t <= NOW, el = pill.current;
    cursor.current = ok ? t : null;
    if (el) {
      el.hidden = !ok;
      if (ok) {
        const n = river.threads.filter(l => t >= l.from && t <= l.to).length;
        el.textContent = `${Math.floor(t)} · ${n} ${plural('vie', n)} en cours`;
        el.style.transform = `translate(${x}px, 0) translateX(-50%)`;
      }
    }
    paint();
  };

  // ---- Cadrage ----
  const bounds = { left: -30, right: (NOW - river.start) * X + 60, top: -Y * 2, bottom: (river.bottom - river.top) * Y + Y * 2 };
  const inset = { top: TOP + AXIS, bottom: 60, right: (padRight ? 470 : 0) + (desktop ? 70 : 0) };
  const frame = (animate: boolean) => pz.fit(bounds, { pad: 10, maxK: 2.6, animate: animate && !reduced(), setFit: true, inset, ms: 700 });
  const goTo = (id: number, animate = true, minK = clamp((desktop ? 17 : 13) / X, 0.62, 1.1)) => {
    const t = byId.get(id), c = pz.container.current;
    if (!t || !c) return;
    const k = Math.max(pz.view.current.k, minK), w = c.clientWidth - inset.right, m = Math.min(t.to, Math.max(t.from + (w * 0.4) / X / k, (t.from + t.to) / 2)), y = yAt(t, m)!;
    const cy = api.selected && !desktop ? TOP + AXIS + 60 : (c.clientHeight + TOP + AXIS - 60) / 2;
    const to = { k, x: w / 2 - (m - river.start) * X * k, y: cy - (y - river.top) * Y * k };
    if (animate && !reduced()) pz.animateTo(to, 700); else { pz.view.current = to; pz.apply(); }
  };
  const open = (animate: boolean) => {
    frame(animate);
    const c = pz.container.current, t = byId.get(subject);
    if (desktop || !c || !t || pz.view.current.k > 0.6) return;
    // Téléphone : trop serré pour se lire. On ouvre sur les années de la personne suivie, à la hauteur de l'écran ; la vue d'ensemble reste à un bouton.
    goTo(subject, false);
    const h = (river.bottom - river.top + 2) * Y, free = c.clientHeight - TOP - AXIS - 76, k = clamp(free / h, 0.62, 1.2);
    const v = { k, x: Math.max(c.clientWidth - 46 - (NOW - river.start) * X * k, 50 - (t.from - river.start) * X * k), y: h * k <= free ? TOP + AXIS + 14 + (free - h * k) / 2 + Y * k : pz.view.current.y };
    pz.view.current = v; pz.apply();
  };
  const latest = useRef({ frame, goTo, open });
  latest.current = { frame, goTo, open };
  useLayoutEffect(() => { latest.current.open(false); if (selected && desktop) latest.current.goTo(selected, false); }, [river]); // eslint-disable-line react-hooks/exhaustive-deps
  const seen = useRef({ focus: api.focusTick, selected });
  useEffect(() => {
    const was = seen.current;
    seen.current = { focus: api.focusTick, selected };
    if (selected && (selected !== was.selected || api.focusTick !== was.focus)) latest.current.goTo(selected);
    else if (!selected && was.selected) setPicked(was.selected);
  }, [selected, api.focusTick]);
  useEffect(() => {
    const on = () => latest.current.open(false);
    addEventListener('resize', on);
    return () => removeEventListener('resize', on);
  }, []);

  const choose = (id: number | null, where?: { x: number; y: number }) => {
    setHover(null);
    if (id && selected) { api.openPerson(id); return; }
    setPicked(id);
    const c = pz.container.current, v = pz.view.current;
    // Le fil passerait sous la carte : on le remonte.
    if (id && where && c && underCard(where, c, desktop)) pz.animateTo({ ...v, y: v.y + c.clientHeight * 0.36 - where.y }, reduced() ? 1 : 500);
  };
  const follow = (id: number) => { setSubject(id); setAll(false); setPicked(null); };
  const shown = hover ?? picked;
  const card = !selected && shown && byId.has(shown) ? model.byId.get(shown)! : null;
  const met = card && elders(model, lives, card.id);
  const metNames = met && met.ids.map(i => model.byId.get(i)!.full);
  const life = card && lives.get(card.id)!;

  return (
    <div className="absolute inset-0 overflow-hidden bg-paper">
      <div ref={pz.container} role="application" tabIndex={0} aria-label="Rivière du temps : glisser pour se déplacer, pincer ou molette pour zoomer, flèches pour passer d’une vie à l’autre, Entrée pour ouvrir la fiche"
        className="absolute inset-0 cursor-grab touch-none select-none outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-core data-[dragging]:cursor-grabbing" style={{ cursor: hover ? 'pointer' : undefined }}
        onPointerMove={e => { if (e.pointerType !== 'mouse') return; const q = local(e); point(q.x); if (!e.buttons) setHover(hit(q, 9)); }}
        onPointerLeave={() => { setHover(null); point(null); }}
        onClick={e => { const q = local(e); choose(hit(q, (e.nativeEvent as PointerEvent).pointerType === 'mouse' ? 9 : 18), q); }}
        onKeyDown={e => {
          const from = byId.get(focus ?? subject);
          if (e.key === 'Enter') { api.openPerson(focus ?? subject); return; }
          if (e.key === 'Escape') { setPicked(null); return; }
          if (!e.key.startsWith('Arrow') || !from) return;
          e.preventDefault();
          const at = (t: Thread) => ({ id: t.id, x: (t.from + t.to) / 2 * X, y: yAt(t, (t.from + t.to) / 2)! * Y });
          const to = focus ? nearestIn(at(from), river.threads.map(at), e.key) : at(from);
          if (to) { choose(to.id); if (!selected) goTo(to.id); }
        }}>
        <canvas ref={ref} className="absolute inset-0 size-full" />
      </div>
      <div ref={pill} hidden aria-hidden className="tabular pointer-events-none absolute left-0 top-[60px] z-[5] whitespace-nowrap rounded-full bg-ink px-2.5 py-0.5 text-[12px] font-semibold text-paper shadow-card" />

      <div className="no-scrollbar pointer-events-none absolute left-0 right-0 top-0 z-10 flex items-center gap-2 overflow-x-auto px-3 py-3 *:pointer-events-auto lg:px-4">
        {modes}
        <div role="group" aria-label="Vies montrées" className="flex shrink-0 items-center rounded-full border border-line bg-surface/85 p-0.5 text-[13px] font-medium shadow-card backdrop-blur">
          {([[false, 'Lignée ' + deName(model.byId.get(subject)!.short)], [true, 'Toute la famille']] as const).map(([v, label]) => (
            <button key={label} aria-pressed={all === v} onClick={() => { setAll(v); setPicked(null); }} className={`whitespace-nowrap rounded-full px-3 py-1 outline-none transition focus-visible:ring-2 focus-visible:ring-core ${all === v ? 'bg-paper-2 text-ink' : 'text-muted hover:text-ink'}`}>{label}</button>
          ))}
        </div>
        {subject !== home && <button onClick={() => follow(home)} className="shrink-0 whitespace-nowrap rounded-full border border-line bg-surface/85 px-3 py-1.5 text-[13px] font-medium text-ink-2 shadow-card backdrop-blur transition hover:text-ink">Revenir à {api.me ? 'vous' : model.byId.get(home)!.short}</button>}
      </div>

      {card && (
        <LifeCard api={api} p={card} pinned={!hover || hover === picked} onClose={() => setPicked(null)}
          actions={(all || card.id !== subject) && <button onClick={() => follow(card.id)} className="rounded-full border border-line px-3.5 py-1.5 text-[13px] font-medium text-ink-2 transition hover:text-ink">Suivre sa lignée</button>}>
          {met && <p>{card.sex === 'F' ? 'Née' : 'Né'} du vivant de {metNames!.slice(0, 3).join(', ')}{metNames!.length > 3 ? ` et ${metNames!.length - 3} autres` : ''}, {met.up < 5 ? plural(ELDERS[met.up], met.ids.length) : `${met.up} générations plus haut`}. {met.years > 0 && `${met.years} ${met.years > 1 ? 'années' : 'année'} en commun${met.ids.length > 1 ? ' au plus' : ''}.`}</p>}
          {!life!.fromSure && <p className="text-muted">Naissance placée vers {Math.round(life!.from)}, d’après ses proches.</p>}
        </LifeCard>
      )}

      <div className="absolute bottom-3 right-3 z-10 flex items-center gap-0.5 rounded-full border border-line bg-surface/90 p-1 shadow-float backdrop-blur lg:bottom-5 lg:left-1/2 lg:right-auto lg:-translate-x-1/2">
        <Ctl label="Dézoomer" onClick={() => pz.zoomAt(1 / 1.4, undefined, undefined, true)}><Minus className="size-4" /></Ctl>
        <Ctl label="Zoomer" onClick={() => pz.zoomAt(1.4, undefined, undefined, true)}><Plus className="size-4" /></Ctl>
        <span className="mx-0.5 h-5 w-px bg-line" />
        <Ctl label="Tout afficher" onClick={() => { setPicked(null); frame(true); }}><Maximize2 className="size-4" /></Ctl>
        <Ctl label={`Aller à ${model.byId.get(subject)!.short}`} onClick={() => goTo(subject)}><Crosshair className="size-4" /></Ctl>
        <Ctl label="Légende" onClick={() => setLegend(l => !l)} active={legend}><Info className="size-4" /></Ctl>
      </div>
      {legend && (
        <LegendBox onClose={() => setLegend(false)}>
          <ul className="space-y-1.5">
            <li>Un fil : une vie, de la naissance à la mort. Une pointe : toujours en vie.</li>
            <li>Anneau doré : les fils se rejoignent au mariage. En pointillé, la date est estimée.</li>
            <li>Bout qui s’efface : date inconnue, estimée d’après les enfants, le mariage ou la fratrie.</li>
            <li>Fil en tirets : filiation à confirmer.</li>
          </ul>
          <ul className="mt-3 grid grid-cols-2 gap-1.5 border-t border-line pt-3">
            {(['core', 'pat', 'mat', 'conj', 'other'] as const).map(b => <li key={b} className={`branch-${b} flex items-center gap-2`}><span className="h-1 w-4 shrink-0 rounded-full bg-[var(--b)]" />{branchShort(api.model, api.me, b)}</li>)}
          </ul>
          {river.missing.length > 0 && <p className="mt-3 border-t border-line pt-3 text-xs text-muted">Sans aucune date pour les placer : {river.missing.map(i => model.byId.get(i)!.full).join(', ')}.</p>}
        </LegendBox>
      )}
    </div>
  );
}

/** La même couleur, transparente. */
const clear = (c: string) => c.replace(/\)$/, ' / 0)');
