import { useState } from 'react';
import { BookOpen, Download, FileText, GitFork, Moon, Search, Sun, Users, History, Map, MoreHorizontal, Crosshair, IdCard, KeyRound, LogIn, LogOut, UserRound } from 'lucide-react';
import { IconButton, Monogram } from './ui';
import type { AppApi } from '../App';

export type ViewName = 'arbre' | 'carte' | 'personnes' | 'chronologie' | 'archives';
export const NAV: { id: ViewName; label: string; Icon: typeof Users }[] = [
  { id: 'arbre', label: 'Arbre', Icon: GitFork },
  { id: 'carte', label: 'Carte', Icon: Map },
  { id: 'personnes', label: 'Personnes', Icon: Users },
  { id: 'chronologie', label: 'Chronologie', Icon: History },
  { id: 'archives', label: 'Actes', Icon: FileText },
];

function useTheme() {
  const [theme, set] = useState(() => document.documentElement.dataset.theme ?? 'light');
  const toggle = () => {
    const t = theme === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = t;
    try { localStorage.setItem('arbre:theme', t); } catch { /* navigation privée */ }
    document.querySelector('meta[name=theme-color]:not([media*=dark])')?.setAttribute('content', t === 'dark' ? '#14181f' : '#f6f1e7');
    set(t);
  };
  return [theme, toggle] as const;
}

export function downloadGedcom() {
  const a = document.createElement('a');
  a.href = '/archive/arbre.ged?' + Date.now();
  a.download = 'arbre.ged';
  a.click();
}

export function Header({ view, onView, api, onWho, onSearch, onNotebook, onSignIn, onSignOut, onAccounts }: {
  view: ViewName; onView: (v: ViewName) => void; api: AppApi; onWho: () => void; onSearch: () => void; onNotebook: () => void; onSignIn: () => void; onSignOut: () => void; onAccounts: () => void;
}) {
  const { stats } = api.model;
  const [theme, toggle] = useTheme();
  const [menu, setMenu] = useState(false);
  return (
    <header className="relative z-30 flex h-14 shrink-0 items-center gap-3 border-b border-line/80 bg-paper/80 px-3 pt-[env(safe-area-inset-top)] backdrop-blur-xl lg:h-16 lg:px-5" style={{ boxSizing: 'content-box' }}>
      <a href="#/arbre" onClick={() => onView('arbre')} className="flex min-w-0 items-center gap-2.5">
        <Crest />
        <span className="flex min-w-0 flex-col leading-none">
          <span className="font-display text-[19px] font-semibold tracking-tight text-ink lg:text-[21px]">{api.model.name}</span>
          <span className="mt-1 hidden truncate text-[11px] text-muted sm:block">
            Archives familiales · {stats.people} personnes · {stats.generations} générations · {stats.pages} pages d’actes
          </span>
        </span>
      </a>

      <nav className="mx-auto hidden items-center gap-1 rounded-full border border-line bg-surface/70 p-1 shadow-card lg:flex" aria-label="Vues">
        {NAV.map(({ id, label, Icon }) => (
          <button
            key={id}
            onClick={() => onView(id)}
            aria-pressed={view === id}
            className={`flex items-center gap-2 rounded-full px-4 py-1.5 text-sm font-medium transition ${view === id ? 'bg-ink text-paper shadow-sm' : 'text-ink-2 hover:bg-paper-2 hover:text-ink'}`}
          >
            <Icon className="size-4" strokeWidth={1.8} />
            {label}
          </button>
        ))}
      </nav>

      <div className="ml-auto flex items-center gap-1 lg:ml-0">
        <button
          onClick={onSearch}
          className="flex h-10 items-center gap-2 rounded-full border border-line bg-surface/70 pl-3 pr-2 text-sm text-muted shadow-card transition hover:border-line-2 hover:text-ink xl:w-56"
        >
          <Search className="size-4" strokeWidth={2} />
          <span className="hidden xl:inline">Rechercher…</span>
          <kbd className="ml-auto hidden rounded-md border border-line bg-paper px-1.5 py-0.5 font-sans text-[10px] text-muted xl:inline">⌘K</kbd>
        </button>
        <div className="hidden items-center lg:flex">
          <IconButton label="Carnet familial" onClick={onNotebook}><BookOpen className="size-[18px]" strokeWidth={1.8} /></IconButton>
          <IconButton label="Exporter en GEDCOM" onClick={downloadGedcom}><Download className="size-[18px]" strokeWidth={1.8} /></IconButton>
          <IconButton label={theme === 'dark' ? 'Thème clair' : 'Thème sombre'} onClick={toggle}>
            {theme === 'dark' ? <Sun className="size-[18px]" strokeWidth={1.8} /> : <Moon className="size-[18px]" strokeWidth={1.8} />}
          </IconButton>
        </div>
        <Profile api={api} onWho={onWho} onSignIn={onSignIn} onSignOut={onSignOut} onAccounts={onAccounts} />
        <div className="relative lg:hidden">
          <IconButton label="Plus" onClick={() => setMenu(m => !m)} active={menu}><MoreHorizontal className="size-5" /></IconButton>
          {menu && (
            <>
              <div className="fixed inset-0 z-40" onClick={() => setMenu(false)} />
              <div className="absolute right-0 top-12 z-50 w-56 overflow-hidden rounded-2xl border border-line bg-surface p-1.5 shadow-float">
                {[
                  { label: 'Carnet familial', Icon: BookOpen, run: onNotebook },
                  { label: 'Exporter en GEDCOM', Icon: Download, run: downloadGedcom },
                  { label: theme === 'dark' ? 'Thème clair' : 'Thème sombre', Icon: theme === 'dark' ? Sun : Moon, run: toggle },
                ].map(({ label, Icon, run }) => (
                  <button key={label} onClick={() => { setMenu(false); run(); }} className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm text-ink hover:bg-paper-2">
                    <Icon className="size-4 text-muted" strokeWidth={1.8} />{label}
                  </button>
                ))}
              </div>
            </>
          )}
        </div>
      </div>
    </header>
  );
}

/** Pastille de la personne choisie : revenir à sa place, ouvrir sa fiche, se connecter ou gérer les comptes. */
function Profile({ api, onWho, onSignIn, onSignOut, onAccounts }: { api: AppApi; onWho: () => void; onSignIn: () => void; onSignOut: () => void; onAccounts: () => void }) {
  const [open, setOpen] = useState(false);
  const p = api.me ? api.model.byId.get(api.me) : null;
  if (!p) return <IconButton label="Qui êtes-vous ?" onClick={onWho}><UserRound className="size-[18px]" strokeWidth={1.8} /></IconButton>;
  const items = [
    { label: 'Revenir à ma place', Icon: Crosshair, run: () => api.centerOn(p.id) },
    { label: 'Ouvrir ma fiche', Icon: IdCard, run: () => api.openPerson(p.id, { reveal: true, view: 'arbre' }) },
    ...(api.account ? [
      ...(api.account.admin ? [{ label: 'Comptes de la famille', Icon: KeyRound, run: onAccounts }] : []),
      { label: 'Se déconnecter', Icon: LogOut, run: onSignOut },
    ] : [
      { label: 'Se connecter', Icon: LogIn, run: onSignIn },
      { label: 'Changer de personne', Icon: Users, run: onWho },
    ]),
  ];
  return (
    <div className="relative" onKeyDown={e => { if (e.key === 'Escape' && open) { e.stopPropagation(); setOpen(false); } }}>
      <button onClick={() => setOpen(o => !o)} aria-label={`Vous êtes ${p.full}`} title={`Vous êtes ${p.full}`} aria-expanded={open}
        className="grid size-10 place-items-center rounded-full outline-none transition hover:bg-paper-2 focus-visible:ring-2 focus-visible:ring-core active:scale-95">
        <Monogram p={p} size={34} />
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} />
          <div className="absolute right-0 top-12 z-50 w-60 overflow-hidden rounded-2xl border border-line bg-surface p-1.5 shadow-float">
            <p className="px-3 pb-2 pt-2 text-[12.5px] text-muted">Vous êtes <span className="font-medium text-ink">{(p.short + ' ' + p.last).trim()}</span>{api.account ? ', connecté à votre compte' : ''}</p>
            {items.map(({ label, Icon, run }) => (
              <button key={label} onClick={() => { setOpen(false); run(); }} className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm text-ink hover:bg-paper-2">
                <Icon className="size-4 text-muted" strokeWidth={1.8} />{label}
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

export function TabBar({ view, onView }: { view: ViewName; onView: (v: ViewName) => void }) {
  return (
    <nav className="relative z-30 grid shrink-0 grid-cols-5 border-t border-line bg-paper/90 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl" aria-label="Vues">
      {NAV.map(({ id, label, Icon }) => (
        <button key={id} onClick={() => onView(id)} aria-pressed={view === id}
          className={`flex flex-col items-center gap-1 py-2 text-[11px] font-medium transition ${view === id ? 'text-ink' : 'text-muted'}`}>
          <span className={`grid h-7 w-12 place-items-center rounded-full transition ${view === id ? 'bg-core-soft text-ink' : ''}`}>
            <Icon className="size-[19px]" strokeWidth={view === id ? 2.1 : 1.7} />
          </span>
          {label}
        </button>
      ))}
    </nav>
  );
}

function Crest() {
  return (
    <svg viewBox="0 0 40 40" className="size-9 shrink-0 text-core" aria-hidden>
      <circle cx="20" cy="20" r="19" fill="var(--core-soft)" />
      <path d="M20 31V18m0 0c0-4-3-7-7-7m7 7c0-4 3-7 7-7m-7 3c0-3 0-6 0-8" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
      <circle cx="13" cy="11" r="2.6" fill="var(--pat)" />
      <circle cx="27" cy="11" r="2.6" fill="var(--mat)" />
      <circle cx="20" cy="8" r="2.6" fill="currentColor" />
      <path d="M13 31h14" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}
