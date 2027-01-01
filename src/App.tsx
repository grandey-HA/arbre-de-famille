import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { AnimatePresence } from 'motion/react';
import { norm, type Manifest, type Model, type RawData } from './lib/model';
import { FIRST_ADDED, buildFamily, mergeCards } from './lib/added';
import { initNotes } from './lib/notes';
import { carnet } from './lib/carnet';
import { comptes, readInvitation, type Account, type Invitation } from './lib/comptes';
import { Header, TabBar, type ViewName } from './components/Shell';
import { TreeView } from './components/TreeView';
import { PersonPanel } from './components/PersonPanel';
import { DocViewer, type ViewerState } from './components/DocViewer';
import { MapPage } from './components/MapPage';
import { Directory } from './components/Directory';
import { TimelinePage } from './components/Timeline';
import { Archives } from './components/Archives';
import { CommandPalette } from './components/CommandPalette';
import { Notebook } from './components/Notebook';
import { WhoAreYou } from './components/WhoAreYou';
import { Accounts, SignIn, Welcome } from './components/Comptes';
import { initPlaces } from './lib/places';
import { initPhotos, type PlacePhoto } from './lib/photos';
import { households, readMe, saveMe, type Me } from './lib/identity';
import { roleFor } from './lib/kinship';

const VIEWS: ViewName[] = ['arbre', 'carte', 'personnes', 'chronologie', 'archives'];

interface Route { view: ViewName; id: number | null; center: number | null; focus: number | null }

/** `#/arbre/4` ouvre la fiche 4 ; `#/centre/4` ouvre l'arbre centré sur elle ;
 * `#/carte/4` montre sa lignée sur la carte, `#/carte/4/fiche` y ajoute sa fiche. */
function parseHash(): Route {
  const [, v, p, sub] = location.hash.split('/');
  const view = (VIEWS.includes(v as ViewName) ? v : 'arbre') as ViewName;
  const id = p && v !== 'invitation' && /^\d+$/.test(p) ? +p : null;
  if (v === 'carte') return { view, id: sub === 'fiche' ? id : null, center: null, focus: id };
  return v === 'centre' ? { view: 'arbre', id: null, center: id, focus: null } : { view, id, center: null, focus: null };
}

/** Première page : sans adresse précise, on arrive à sa place dans l'arbre. Un lien partagé garde sa cible. */
function firstRoute(): Route {
  const r = parseHash(), me = readMe();
  if (!me || !['', '#', '#/', '#/arbre'].includes(location.hash)) return r;
  history.replaceState(null, '', '#/centre/' + me);
  return { ...r, center: me };
}

function useMedia(q: string) {
  return useSyncExternalStore(
    cb => { const m = matchMedia(q); m.addEventListener('change', cb); return () => m.removeEventListener('change', cb); },
    () => matchMedia(q).matches,
  );
}

export interface AppApi {
  model: Model;
  desktop: boolean;
  selected: number | null;
  openPerson: (id: number, opts?: { reveal?: boolean; view?: ViewName }) => void;
  closePerson: () => void;
  openDoc: (state: ViewerState) => void;
  focusTick: number;
  /** Personne placée au milieu de l'arbre. */
  center: number | null;
  centerTick: number;
  centerOn: (id: number | null) => void;
  /** Personne dont la carte montre la lignée. */
  mapFocus: number | null;
  focusOnMap: (id: number | null) => void;
  /** Compte connecté : lui seul peut écrire. */
  account: Account | null;
  /** Fait `run` si on est connecté, sinon propose d'abord de se connecter. */
  signed: (run: () => void) => void;
  /** Sa place dans l'arbre : le compte connecté, sinon la personne choisie sur cet appareil ; `null` si on regarde seulement. */
  me: number | null;
  chooseMe: (id: number | null) => void;
  /** Lien avec la personne choisie. */
  roleOf: (id: number) => string;
  /** Texte où chercher : fiche et lien affiché. */
  searchOf: (id: number) => string;
}

export default function App() {
  const [archive, setArchive] = useState<{ raw: RawData; manifest: Manifest } | null>(null);
  const { fiches, ready, error: offline } = useSyncExternalStore(carnet.subscribe, carnet.state);
  const model = useMemo(() => {
    if (!archive) return null;
    initNotes(mergeCards(archive.raw, fiches).personnes); // les notes gardées sur l'appareil se lisent dès le premier affichage
    return buildFamily(archive.raw, archive.manifest, fiches);
  }, [archive, fiches]);
  const [error, setError] = useState('');
  const [{ view, id, center, focus }, setRoute] = useState(firstRoute);
  const [saved, setSaved] = useState<Me>(() => readMe());
  const [asking, setAsking] = useState(false);
  const { moi: account, ready: known, error: unknown } = useSyncExternalStore(comptes.subscribe, comptes.state);
  const [signing, setSigning] = useState<{ id: number | null; then?: () => void; skip?: () => void } | null>(null);
  const [invitation, setInvitation] = useState<Invitation | null>(() => readInvitation(location.hash));
  const [accounts, setAccounts] = useState(false);
  const [viewer, setViewer] = useState<ViewerState | null>(null);
  const [palette, setPalette] = useState(false);
  const [notebook, setNotebook] = useState(false);
  const [focusTick, setFocusTick] = useState(0);
  const [centerTick, setCenterTick] = useState(0);
  const desktop = useMedia('(min-width: 1024px)');

  // Le carnet arrive à part : sans lui, l'arbre s'affiche quand même. Relu quand on revient sur l'appli.
  useEffect(() => {
    const load = () => { void carnet.load(); void comptes.load(); };
    load();
    const back = () => { if (document.visibilityState === 'visible') load(); };
    document.addEventListener('visibilitychange', back);
    return () => document.removeEventListener('visibilitychange', back);
  }, []);

  useEffect(() => {
    // « no-cache » : le navigateur vérifie toujours s'il existe une version plus récente.
    Promise.all(['genealogie', 'manifest', 'lieux'].map(f => fetch(`/archive/${f}.json`, { cache: 'no-cache' })))
      .then(async all => {
        // Sans le fichier, le serveur local renvoie la page d'accueil : on regarde donc aussi le type.
        if (all.some(r => !r.ok || !r.headers.get('content-type')?.includes('json'))) throw Error('Données absentes : lancer « npm run import ».');
        const [raw, manifest, lieux]: [RawData, Manifest, { communes: Record<string, [number, number]>; photos: PlacePhoto[] }] = await Promise.all(all.map(r => r.json())) as never;
        initPlaces(lieux.communes);
        initPhotos(lieux.photos);
        document.title = raw.nom + ' · Archives familiales';
        setArchive({ raw, manifest });
      })
      .catch(e => setError(e.message));
  }, []);

  useEffect(() => {
    const on = () => setRoute(prev => {
      const r = parseHash(), invited = readInvitation(location.hash);
      if (invited) setInvitation(invited);
      // Une fiche ouverte ou un autre onglet ne défait pas le centrage ; l'arbre nu, si.
      return { ...r, center: r.center ?? (r.id || r.view !== 'arbre' ? prev.center : null), focus: r.view === 'carte' ? r.focus : prev.focus };
    });
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);

  const go = useCallback((v: ViewName, pid: number | null) => {
    const on = v === 'carte' ? pid ?? focus : focus;
    const h = v === 'carte' ? '#/carte' + (on ? '/' + on : '') + (pid ? '/fiche' : '') : v === 'arbre' && !pid && center ? '#/centre/' + center : '#/' + v + (pid ? '/' + pid : '');
    if (location.hash !== h) history.pushState(null, '', h);
    setRoute({ view: v, id: pid, center, focus: on });
  }, [center, focus]);

  const focusOnMap = useCallback((f: number | null) => {
    const h = '#/carte' + (f ? '/' + f : '');
    if (location.hash !== h) history.pushState(null, '', h);
    setRoute(r => ({ view: 'carte', id: null, center: r.center, focus: f }));
  }, []);

  const centerOn = useCallback((c: number | null) => {
    const h = c ? '#/centre/' + c : '#/arbre';
    if (location.hash !== h) history.pushState(null, '', h);
    setRoute(r => ({ view: 'arbre', id: null, center: c, focus: r.focus }));
    setCenterTick(t => t + 1);
  }, []);

  // Une fiche retirée de l'arbre depuis le dernier passage : on redemande.
  const me = useMemo<Me>(() => (account && model?.byId.has(account.personne) ? account.personne : model && saved && !households(model).some(h => h.people.some(p => p.id === saved)) ? undefined : saved), [model, saved, account]);
  // Le compte dit peut-être déjà qui on est, et une personne ajoutée arrive avec le carnet : on les attend avant de redemander.
  const picking = !invitation && (asking || (me === undefined && (known || !!unknown) && !(saved && saved >= FIRST_ADDED && !ready && !offline)));
  const settle = useCallback((pid: number | null) => {
    saveMe(pid);
    setSaved(pid);
    setAsking(false);
    // À la première visite, un lien vers une fiche ou une place garde sa cible.
    if (pid && view === 'arbre' && (me !== undefined || (!id && !center))) centerOn(pid);
  }, [me, view, id, center, centerOn]);
  /** Se choisir : si cette personne a un compte, on lui propose de s'y connecter. */
  const chooseMe = useCallback((pid: number | null) => {
    if (pid && !account && comptes.has(pid)) setSigning({ id: pid, skip: () => { setSigning(null); settle(pid); } });
    else settle(pid);
  }, [account, settle]);
  const signed = useCallback((run: () => void) => { if (comptes.state().moi) run(); else setSigning({ id: me ?? null, then: run }); }, [me]);
  const leaveInvitation = () => { setInvitation(null); if (readInvitation(location.hash)) history.replaceState(null, '', center ? '#/centre/' + center : '#/arbre'); };
  const people = useMemo(() => new Map(model?.people.map(p => {
    const role = roleFor(model, me ?? null, p);
    return [p.id, { role, search: p.search + ' ' + norm(role) }];
  })), [model, me]);

  const openPerson = useCallback((pid: number, opts: { reveal?: boolean; view?: ViewName } = {}) => {
    // Sur la carte, choisir quelqu'un (recherche) montre sa lignée ; sa fiche s'ouvre à la demande.
    if (view === 'carte' && !opts.view && !id) { focusOnMap(pid); return; }
    go(opts.view ?? view, pid);
    if (opts.reveal) setFocusTick(t => t + 1);
  }, [go, view, id, focusOnMap]);
  const closePerson = useCallback(() => go(view, null), [go, view]);

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const typing = (e.target as HTMLElement)?.closest('input, textarea, [contenteditable]');
      if (picking || signing || invitation || accounts) return;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setPalette(p => !p); return; }
      if (typing || viewer || palette || notebook) return;
      if (e.key === '/') { e.preventDefault(); setPalette(true); }
      else if (e.key === 'Escape' && id) closePerson();
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [viewer, palette, notebook, picking, signing, invitation, accounts, id, closePerson]);

  const api = useMemo<AppApi | null>(() => model && ({
    model, desktop, selected: id && model.byId.has(id) ? id : null, openPerson, closePerson, openDoc: setViewer, focusTick,
    center: center && model.byId.get(center)?.row != null ? center : null, centerTick, centerOn,
    mapFocus: focus && model.byId.has(focus) ? focus : null, focusOnMap,
    account, signed, me: me ?? null, chooseMe, roleOf: i => people.get(i)?.role ?? '', searchOf: i => people.get(i)?.search ?? '',
  }), [model, desktop, id, openPerson, closePerson, focusTick, center, centerTick, centerOn, focus, focusOnMap, account, signed, me, chooseMe, people]);

  if (error) return <Splash><p className="max-w-sm text-center text-ink-2">{error}</p></Splash>;
  if (!api) return <Splash><div className="size-8 animate-spin rounded-full border-2 border-line border-t-core" /></Splash>;

  const panelOpen = api.selected != null;
  return (
    <>
    <div className="grain relative flex h-dvh flex-col overflow-hidden" inert={picking}>
      <Header
        view={view}
        onView={v => v === 'carte' ? focusOnMap(api.selected ?? focus) : go(v, api.selected)}
        api={api}
        onWho={() => setAsking(true)}
        onSearch={() => setPalette(true)}
        onNotebook={() => setNotebook(true)}
        onSignIn={() => setSigning({ id: api.me })}
        onSignOut={() => void comptes.signOut().catch(() => {})}
        onAccounts={() => setAccounts(true)}
      />
      <main className="relative min-h-0 flex-1">
        {view === 'arbre' && <TreeView api={api} />}
        {view === 'carte' && <MapPage api={api} padRight={panelOpen && desktop} />}
        {view === 'personnes' && <Directory api={api} padRight={panelOpen && desktop} />}
        {view === 'chronologie' && <TimelinePage api={api} padRight={panelOpen && desktop} />}
        {view === 'archives' && <Archives api={api} padRight={panelOpen && desktop} />}
        <AnimatePresence>
          {panelOpen && <PersonPanel key="panel" api={api} id={api.selected!} />}
        </AnimatePresence>
      </main>
      {!desktop && <TabBar view={view} onView={v => go(v, null)} />}
      <AnimatePresence>
        {viewer && <DocViewer key="viewer" api={api} state={viewer} onChange={setViewer} onClose={() => setViewer(null)} />}
        {palette && <CommandPalette key="palette" api={api} onView={v => go(v, null)} onClose={() => setPalette(false)} />}
        {notebook && <Notebook key="notebook" api={api} onClose={() => setNotebook(false)} />}
      </AnimatePresence>
    </div>
    <AnimatePresence>
      {picking && <WhoAreYou key="qui" model={api.model} me={api.me} onChoose={chooseMe} onCancel={me === undefined ? undefined : () => setAsking(false)} />}
    </AnimatePresence>
    {signing && <SignIn api={api} id={signing.id} skip={signing.skip} onClose={() => setSigning(null)}
      onDone={pid => { const { then } = signing; setSigning(null); if (then) { saveMe(pid); setSaved(pid); then(); } else settle(pid); }} />}
    {invitation && <Welcome key={invitation.jeton} api={api} invitation={invitation} onClose={leaveInvitation} onDone={pid => { leaveInvitation(); settle(pid); }} />}
    {accounts && <Accounts api={api} onClose={() => setAccounts(false)} />}
    </>
  );
}

function Splash({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid h-dvh place-items-center bg-paper p-8">
      <div className="flex flex-col items-center gap-6">
        <p className="font-display text-3xl italic text-ink">Archives familiales</p>
        {children}
      </div>
    </div>
  );
}
