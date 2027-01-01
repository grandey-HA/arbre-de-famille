import { Footprints, GitFork, List, MapPin, Rainbow, Sparkles, Waves } from 'lucide-react';

/** Pages à plusieurs présentations ; la première est celle par défaut. Le choix reste sur l'appareil. */
const PAGES = {
  arbre: { label: 'Présentation de l’arbre', modes: [['arbre', 'Arbre', GitFork], ['eventail', 'Éventail', Rainbow], ['constellation', 'Constellation', Sparkles]] },
  carte: { label: 'Présentation de la carte', modes: [['naissances', 'Naissances', MapPin], ['voyage', 'Voyage', Footprints]] },
  chronologie: { label: 'Présentation de la chronologie', modes: [['evenements', 'Événements', List], ['riviere', 'Rivière du temps', Waves]] },
} as const;
type Page = keyof typeof PAGES;
export type Mode<P extends Page> = (typeof PAGES)[P]['modes'][number][0];

const key = (page: Page) => `arbre:vue-${page}`;
export function savedMode<P extends Page>(page: P): Mode<P> {
  const modes = PAGES[page].modes;
  let v: string | null = null;
  try { v = localStorage.getItem(key(page)); } catch { /* navigation privée */ }
  return (modes.find(m => m[0] === v) ?? modes[0])[0] as Mode<P>;
}
export function saveMode(mode: string, page: Page) {
  try { localStorage.setItem(key(page), mode); } catch { /* navigation privée */ }
}

/** Passe d'une présentation à l'autre. */
export function ModeSwitch<P extends Page>({ page, mode, onMode }: { page: P; mode: Mode<P>; onMode: (m: Mode<P>) => void }) {
  return (
    <div role="group" aria-label={PAGES[page].label} className="flex w-max shrink-0 items-center rounded-full border border-line bg-surface/85 p-0.5 shadow-card backdrop-blur">
      {PAGES[page].modes.map(([id, label, Icon]) => (
        <button key={id} onClick={() => mode !== id && onMode(id as Mode<P>)} aria-pressed={mode === id}
          className={`flex items-center gap-1.5 whitespace-nowrap rounded-full px-3 py-1 text-[13px] font-medium outline-none transition focus-visible:ring-2 focus-visible:ring-core ${mode === id ? 'bg-ink text-paper' : 'text-ink-2 hover:text-ink'}`}>
          <Icon className="size-3.5" />{label}
        </button>
      ))}
    </div>
  );
}
