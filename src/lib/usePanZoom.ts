import { useCallback, useEffect, useMemo, useRef } from 'react';

export interface View { x: number; y: number; k: number }
export interface Bounds { left: number; top: number; right: number; bottom: number }
interface Options {
  min: number;
  max: number;
  /** Appelé à chaque image (pour les éléments qui suivent la vue). */
  onChange?: (v: View) => void;
  /** Double-tap / double-clic : facteur de zoom, ou bascule plein écran / zoom. */
  doubleTap?: 'zoom' | 'toggle';
  /** Balayage horizontal quand l'image est à sa taille d'ajustement (visionneuse). */
  onSwipe?: (dir: 1 | -1) => void;
  /** Pas d'inertie quand le contenu doit revenir en place (visionneuse). */
  inertia?: boolean;
  /** Point du contenu à saisir sous le doigt (position dans le cadre) ; sinon le geste déplace la vue. */
  grab?: (p: { x: number; y: number }, e: PointerEvent) => Held | null;
}
export interface Held { move: (p: { x: number; y: number }) => void; end: () => void }

const NO_INSET = { top: 0, right: 0, bottom: 0 };
const ease = (t: number) => 1 - Math.pow(1 - t, 3);

/**
 * Déplacement et zoom fluides : souris, molette, trackpad, pincement à deux doigts,
 * double-tap, inertie. Le transform est posé directement sur le DOM (pas de rendu React).
 */
export function usePanZoom<C extends HTMLElement, T extends HTMLElement>(opts: Options) {
  const container = useRef<C>(null);
  const content = useRef<T>(null);
  const view = useRef<View>({ x: 0, y: 0, k: 1 });
  const fitK = useRef(1);
  const fitView = useRef<View | null>(null);
  const anim = useRef(0);
  const moved = useRef(false);
  const o = useRef(opts);
  o.current = opts;

  const apply = useCallback(() => {
    const v = view.current, el = content.current, c = container.current;
    if (el) el.style.transform = `translate3d(${v.x}px, ${v.y}px, 0) scale(${v.k})`;
    if (c) {
      c.style.setProperty('--tx', v.x + 'px');
      c.style.setProperty('--ty', v.y + 'px');
      c.style.setProperty('--k', String(v.k));
    }
    o.current.onChange?.(v);
  }, []);

  const stop = () => cancelAnimationFrame(anim.current);

  const animateTo = useCallback((t: View, ms = 480) => {
    stop();
    const from = { ...view.current }, t0 = performance.now();
    const step = (now: number) => {
      const p = Math.min(1, (now - t0) / ms), e = ease(p);
      view.current = { x: from.x + (t.x - from.x) * e, y: from.y + (t.y - from.y) * e, k: from.k + (t.k - from.k) * e };
      apply();
      if (p < 1) anim.current = requestAnimationFrame(step);
    };
    anim.current = requestAnimationFrame(step);
  }, [apply]);

  const clampK = (k: number) => Math.max(o.current.min * fitK.current, Math.min(o.current.max * fitK.current, k));

  const zoomAt = useCallback((factor: number, px?: number, py?: number, animate = false) => {
    const c = container.current;
    if (!c) return;
    const v = view.current, x = px ?? c.clientWidth / 2, y = py ?? c.clientHeight / 2;
    const k = clampK(v.k * factor);
    const t = { k, x: x - (x - v.x) * k / v.k, y: y - (y - v.y) * k / v.k };
    if (animate) animateTo(t, 260); else { stop(); view.current = t; apply(); }
  }, [apply, animateTo]);

  /** Cadre un rectangle du contenu. `pad` en pixels écran, `inset` pour les bords occupés (barres, fiche) ; `maxK` limite le zoom. */
  const fit = useCallback((b: Bounds, { pad = 32, inset = NO_INSET, maxK = 1.2, animate = true, setFit = false, ms = 480 } = {}) => {
    const c = container.current;
    if (!c || !c.clientWidth) return;
    const free = { w: c.clientWidth - inset.right, h: c.clientHeight - inset.top - inset.bottom };
    const w = free.w - pad * 2, h = free.h - pad * 2;
    const k = Math.min(w / (b.right - b.left), h / (b.bottom - b.top), maxK);
    const t = { k, x: free.w / 2 - (b.left + b.right) / 2 * k, y: inset.top + free.h / 2 - (b.top + b.bottom) / 2 * k };
    if (setFit) { fitK.current = k; fitView.current = t; }
    if (animate) animateTo(t, ms); else { stop(); view.current = t; apply(); }
  }, [apply, animateTo]);

  const centerOn = useCallback((x: number, y: number, k?: number) => {
    const c = container.current;
    if (!c) return;
    const kk = k ?? view.current.k;
    animateTo({ k: kk, x: c.clientWidth / 2 - x * kk, y: c.clientHeight / 2 - y * kk });
  }, [animateTo]);

  useEffect(() => {
    const c = container.current;
    if (!c) return;
    const pts = new Map<number, { x: number; y: number }>();
    let pinch = 0, start = { x: 0, y: 0 }, last = { x: 0, y: 0, t: 0 }, vel = { x: 0, y: 0 };
    let lastTap = { t: 0, x: 0, y: 0 }, multi = false, held: Held | null = null;
    const local = (e: { clientX: number; clientY: number }) => {
      const r = c.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    };
    const atFit = () => view.current.k <= fitK.current * 1.03;

    const down = (e: PointerEvent) => {
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      if ((e.target as HTMLElement).closest('[data-nopan]')) return;
      stop();
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pts.size === 1) { moved.current = false; multi = false; start = { x: e.clientX, y: e.clientY }; last = { x: e.clientX, y: e.clientY, t: performance.now() }; vel = { x: 0, y: 0 }; held = o.current.grab?.(local(e), e) ?? null; }
      if (pts.size === 2) { held?.end(); held = null; multi = true; const [a, b] = [...pts.values()]; pinch = Math.hypot(a.x - b.x, a.y - b.y); }
    };
    const move = (e: PointerEvent) => {
      const p = pts.get(e.pointerId);
      if (!p) return;
      const dx = e.clientX - p.x, dy = e.clientY - p.y;
      if (!moved.current && Math.hypot(e.clientX - start.x, e.clientY - start.y) < 5 && pts.size === 1) return;
      if (!moved.current) { moved.current = true; try { c.setPointerCapture(e.pointerId); } catch { /* déjà relâché */ } c.dataset.dragging = '1'; }
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (held) { held.move(local(e)); return; }
      if (pts.size >= 2) {
        const [a, b] = [...pts.values()], d = Math.hypot(a.x - b.x, a.y - b.y);
        const m = local({ clientX: (a.x + b.x) / 2, clientY: (a.y + b.y) / 2 });
        if (pinch) zoomAt(d / pinch, m.x, m.y);
        view.current = { ...view.current, x: view.current.x + dx / 2, y: view.current.y + dy / 2 };
        apply();
        pinch = d;
      } else {
        view.current = { ...view.current, x: view.current.x + dx, y: view.current.y + dy };
        apply();
        const now = performance.now(), dt = Math.max(1, now - last.t);
        vel = { x: 0.8 * (e.clientX - last.x) / dt + 0.2 * vel.x, y: 0.8 * (e.clientY - last.y) / dt + 0.2 * vel.y };
        last = { x: e.clientX, y: e.clientY, t: now };
      }
    };
    const up = (e: PointerEvent) => {
      if (!pts.has(e.pointerId)) return;
      pts.delete(e.pointerId);
      if (pts.size === 1) { pinch = 0; return; }
      if (pts.size) return;
      delete c.dataset.dragging;
      const freed = held;
      held?.end();
      held = null;
      if (freed && moved.current) return;
      const opt = o.current;
      if (!moved.current) {
        const now = performance.now(), p = local(e);
        if (now - lastTap.t < 320 && Math.hypot(p.x - lastTap.x, p.y - lastTap.y) < 30) {
          lastTap.t = 0;
          if (opt.doubleTap === 'toggle') {
            if (atFit()) zoomAt(2.6, p.x, p.y, true); else if (fitView.current) animateTo(fitView.current, 300);
          } else if (opt.doubleTap === 'zoom') zoomAt(1.8, p.x, p.y, true);
        } else lastTap = { t: now, x: p.x, y: p.y };
        return;
      }
      const dx = e.clientX - start.x;
      if (opt.onSwipe && !multi && fitView.current && Math.abs(view.current.k - fitView.current.k) < fitView.current.k * 0.03) {
        if (Math.abs(dx) > 70) opt.onSwipe(dx < 0 ? 1 : -1);
        else animateTo(fitView.current, 260);
        return;
      }
      if (opt.inertia !== false && performance.now() - last.t < 80 && Math.hypot(vel.x, vel.y) > 0.25) {
        let vx = vel.x * 16, vy = vel.y * 16;
        const glide = () => {
          vx *= 0.92; vy *= 0.92;
          view.current = { ...view.current, x: view.current.x + vx, y: view.current.y + vy };
          apply();
          if (Math.hypot(vx, vy) > 0.4) anim.current = requestAnimationFrame(glide);
        };
        anim.current = requestAnimationFrame(glide);
      }
    };
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      stop();
      const p = local(e);
      const mouseWheel = !e.ctrlKey && e.deltaX === 0 && Math.abs(e.deltaY) >= 40 && Number.isInteger(e.deltaY);
      if (e.ctrlKey || mouseWheel) zoomAt(Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0018)), p.x, p.y);
      else { view.current = { ...view.current, x: view.current.x - e.deltaX, y: view.current.y - e.deltaY }; apply(); }
    };
    const click = (e: MouseEvent) => { if (moved.current) { e.stopPropagation(); e.preventDefault(); moved.current = false; } };
    const dbl = (e: MouseEvent) => e.preventDefault();

    c.addEventListener('pointerdown', down);
    c.addEventListener('pointermove', move);
    c.addEventListener('pointerup', up);
    c.addEventListener('pointercancel', up);
    c.addEventListener('wheel', wheel, { passive: false });
    c.addEventListener('click', click, true);
    c.addEventListener('dblclick', dbl);
    return () => {
      c.removeEventListener('pointerdown', down);
      c.removeEventListener('pointermove', move);
      c.removeEventListener('pointerup', up);
      c.removeEventListener('pointercancel', up);
      c.removeEventListener('wheel', wheel);
      c.removeEventListener('click', click, true);
      c.removeEventListener('dblclick', dbl);
      held?.end();
      stop();
    };
  }, [apply, animateTo, zoomAt]);

  return useMemo(() => ({ container, content, view, fit, centerOn, zoomAt, animateTo, apply }), [fit, centerOn, zoomAt, animateTo, apply]);
}
