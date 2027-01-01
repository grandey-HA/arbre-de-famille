import { useCallback, useEffect, useLayoutEffect, useRef, type ReactNode } from 'react';
import { ArrowRight, X } from 'lucide-react';
import type { AppApi } from '../App';
import type { Branch } from '../lib/tree';
import type { Person } from '../lib/model';
import { Monogram } from './ui';

export const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
export const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
export const DISPLAY = '"Fraunces Variable", Georgia, serif', SANS = '"Inter Variable", system-ui, sans-serif';

const INKS = ['core', 'pat', 'mat', 'conj', 'other', 'gold', 'wine', 'ink', 'ink-2', 'muted', 'line', 'line-2', 'paper', 'paper-2', 'surface'] as const;
export type Inks = Record<(typeof INKS)[number] | Branch, string>;
export type Draw = (g: CanvasRenderingContext2D, w: number, h: number, ink: Inks) => void;

/** Dessin sur canvas : suit la taille de l'écran, le thème et l'arrivée des polices. `paint` demande une image. */
export function useCanvas(draw: Draw) {
  const ref = useRef<HTMLCanvasElement>(null);
  const latest = useRef(draw), inks = useRef<Inks | null>(null), raf = useRef(0);
  latest.current = draw;

  const now = useCallback(() => {
    raf.current = 0;
    const c = ref.current, g = c?.getContext('2d');
    if (!c || !g || !c.clientWidth) return;
    const dpr = Math.min(2, devicePixelRatio || 1), w = c.clientWidth, h = c.clientHeight;
    if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); }
    if (!inks.current) {
      const css = getComputedStyle(c);
      inks.current = Object.fromEntries(INKS.map(k => [k, css.getPropertyValue('--' + k).trim()])) as Inks;
    }
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, h);
    latest.current(g, w, h, inks.current);
  }, []);
  const paint = useCallback(() => { raf.current ||= requestAnimationFrame(now); }, [now]);

  useLayoutEffect(() => { now(); });
  useEffect(() => {
    const size = new ResizeObserver(now);
    size.observe(ref.current!);
    const theme = new MutationObserver(() => { inks.current = null; now(); });
    theme.observe(document.documentElement, { attributeFilter: ['data-theme'] });
    void document.fonts?.ready.then(now);
    return () => { size.disconnect(); theme.disconnect(); cancelAnimationFrame(raf.current); raf.current = 0; };
  }, [now]);
  return { ref, paint };
}

/** Écrit des noms sans qu'ils se chevauchent : les premiers demandés sont servis d'abord. */
export function labeler(g: CanvasRenderingContext2D, halo: string) {
  const taken: [number, number, number, number][] = [];
  g.lineJoin = 'round';
  return (text: string, x: number, y: number, o: { color: string; font: string; size: number; align?: 'left' | 'center'; force?: boolean; pad?: number; alpha?: number }) => {
    g.font = o.font;
    const w = g.measureText(text).width, l = o.align === 'center' ? x - w / 2 : x, p = o.pad ?? 3;
    const b: [number, number, number, number] = [l - p, y - o.size / 2 - p, l + w + p, y + o.size / 2 + p];
    if (!o.force && taken.some(t => b[0] < t[2] && b[2] > t[0] && b[1] < t[3] && b[3] > t[1])) return false;
    taken.push(b);
    g.globalAlpha = o.alpha ?? 1;
    g.textAlign = 'left';
    g.textBaseline = 'middle';
    g.lineWidth = 4;
    g.strokeStyle = halo;
    g.strokeText(text, l, y);
    g.fillStyle = o.color;
    g.fillText(text, l, y);
    g.globalAlpha = 1;
    return true;
  };
}

/** Personne désignée : qui, quand, quel lien ; épinglée, elle propose sa fiche. */
export function LifeCard({ api, p, pinned, children, actions, onClose }: { api: AppApi; p: Person; pinned: boolean; children?: ReactNode; actions?: ReactNode; onClose: () => void }) {
  return (
    <div data-pinned={pinned || undefined} aria-live="polite"
      className={`absolute bottom-[68px] left-3 right-3 z-10 rounded-2xl border border-line bg-surface/95 p-4 text-ink shadow-float backdrop-blur sm:right-auto sm:w-[340px] lg:bottom-5 lg:left-5 ${pinned ? '' : 'pointer-events-none'}`}>
      <div className="flex items-start gap-3">
        <Monogram p={p} size={42} />
        <div className="min-w-0 flex-1">
          <p className="font-display text-[18px] font-semibold leading-tight">{p.full}</p>
          <p className="tabular mt-0.5 text-[12.5px] text-ink-2">{[p.span, api.roleOf(p.id)].filter(Boolean).join(' · ')}</p>
        </div>
        {pinned && <button onClick={onClose} aria-label="Fermer" className="-m-1.5 grid size-8 shrink-0 place-items-center rounded-full text-muted hover:text-ink"><X className="size-4" /></button>}
      </div>
      {children && <div className="mt-2.5 space-y-1 text-[13px] leading-snug text-ink-2">{children}</div>}
      {pinned && (
        <div className="mt-3 flex flex-wrap gap-2">
          <button onClick={() => api.openPerson(p.id)} className="flex items-center gap-1.5 rounded-full bg-ink px-3.5 py-1.5 text-[13px] font-medium text-paper transition active:scale-95">Ouvrir la fiche<ArrowRight className="size-3.5" /></button>
          {actions}
        </div>
      )}
    </div>
  );
}

/** Ce point de l'écran serait-il caché par la carte d'une personne ? */
export const underCard = (p: { x: number; y: number }, c: HTMLElement, desktop: boolean) => (desktop ? p.x < 380 && p.y > c.clientHeight - 210 : p.y > c.clientHeight - 300);

/** Panneau de légende, au-dessus de la barre de commandes. */
export function LegendBox({ onClose, children }: { onClose: () => void; children: ReactNode }) {
  return (
    <div className="absolute bottom-16 right-3 z-20 w-72 rounded-2xl border border-line bg-surface/95 p-4 text-[13px] text-ink-2 shadow-float backdrop-blur lg:bottom-20 lg:left-1/2 lg:right-auto lg:-translate-x-1/2">
      <div className="mb-2 flex items-center justify-between">
        <span className="font-display text-base font-semibold text-ink">Légende</span>
        <button onClick={onClose} aria-label="Fermer" className="text-muted hover:text-ink"><X className="size-4" /></button>
      </div>
      {children}
    </div>
  );
}

/** Voisin le plus proche dans la direction d'une flèche du clavier. */
export function nearestIn<T extends { x: number; y: number }>(from: { x: number; y: number }, all: T[], key: string): T | null {
  const [dx, dy] = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] } as Record<string, [number, number]>)[key] ?? [0, 0];
  let best: T | null = null, score = Infinity;
  for (const p of all) {
    const x = p.x - from.x, y = p.y - from.y, ahead = x * dx + y * dy, aside = Math.abs(x * dy) + Math.abs(y * dx);
    if (ahead < 1 || aside > ahead * 1.6) continue;
    const s = ahead + aside * 2;
    if (s < score) { score = s; best = p; }
  }
  return best;
}
