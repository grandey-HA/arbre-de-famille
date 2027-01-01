import { useMemo, useState, useSyncExternalStore } from 'react';
import { Check, Copy, Eye, EyeOff, Search, Share2, UserPlus, X } from 'lucide-react';
import type { AppApi } from '../App';
import { comptes, type Invitation, type Member } from '../lib/comptes';
import { households, keeper } from '../lib/identity';
import { norm, type Person } from '../lib/model';
import { Dialog, Problem, dayOf, field, primary, quiet, useTask } from './Carnet';
import { Monogram } from './ui';

const MIN = 8;
const useComptes = () => useSyncExternalStore(comptes.subscribe, comptes.state);
export const signature = (p: Person) => (p.short + ' ' + p.last).trim();

/** Cadre commun aux fenêtres des comptes. */
function Sheet({ title, onClose, busy = false, onSubmit, children }: { title: string; onClose: () => void; busy?: boolean; onSubmit?: () => void; children: React.ReactNode }) {
  return (
    <Dialog label={title} onClose={() => { if (!busy) onClose(); }}>
      <form onClick={e => e.stopPropagation()} onSubmit={e => { e.preventDefault(); onSubmit?.(); }}
        className="max-h-[92dvh] w-full max-w-md space-y-4 overflow-y-auto rounded-t-[28px] border border-line bg-surface p-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] shadow-float sm:rounded-[28px]">
        <div className="flex items-start justify-between gap-3">
          <h2 className="font-display text-2xl font-semibold leading-tight tracking-tight text-ink">{title}</h2>
          <button type="button" onClick={onClose} disabled={busy} aria-label="Fermer" className="-mr-2 -mt-1 grid size-11 shrink-0 place-items-center rounded-full text-muted hover:bg-paper-2 hover:text-ink"><X className="size-5" /></button>
        </div>
        {children}
      </form>
    </Dialog>
  );
}

/** `user` aide le navigateur à ranger le mot de passe sous le bon prénom. */
function Password({ value, onChange, user, fresh = false }: { value: string; onChange: (v: string) => void; user: string; fresh?: boolean }) {
  const [clear, setClear] = useState(false);
  return (
    <div className="relative">
      <input type="text" name="username" autoComplete="username" value={user} readOnly tabIndex={-1} aria-hidden className="sr-only" />
      <input autoFocus type={clear ? 'text' : 'password'} name="password" autoComplete={fresh ? 'new-password' : 'current-password'} value={value} maxLength={200} onChange={e => onChange(e.target.value)}
        aria-label="Mot de passe" placeholder={fresh ? 'Choisissez un mot de passe' : 'Mot de passe'} className={field + ' pr-14'} />
      <button type="button" onClick={() => setClear(c => !c)} aria-label={clear ? 'Cacher le mot de passe' : 'Montrer le mot de passe'} className="absolute right-1 top-1/2 grid size-11 -translate-y-1/2 place-items-center rounded-full text-muted hover:text-ink">
        {clear ? <EyeOff className="size-[18px]" /> : <Eye className="size-[18px]" />}
      </button>
    </div>
  );
}

/** Connexion : son prénom, son mot de passe. `skip` laisse entrer pour regarder seulement. */
export function SignIn({ api, id, onDone, onClose, skip }: { api: AppApi; id: number | null; onDone: (personne: number) => void; onClose: () => void; skip?: () => void }) {
  const list = useComptes().comptes.filter(c => c.actif !== false);
  const [who, setWho] = useState<number | null>(() => (id && comptes.has(id) ? id : list.length === 1 ? list[0].personne : null));
  const [mot, setMot] = useState('');
  const { busy, error, run } = useTask();
  const chosen = list.find(c => c.personne === who);
  return (
    <Sheet title="Se connecter" busy={busy} onClose={onClose} onSubmit={() => { if (who && mot) void run(async () => { await comptes.signIn(who, mot); onDone(who); }); }}>
      {!list.length ? <p className="text-[15px] leading-relaxed text-ink-2">Les comptes s’ouvrent sur invitation. Demandez un lien à {keeper(api.model)}.</p> : <>
        <div role="radiogroup" aria-label="Votre prénom" className="flex flex-wrap gap-2">
          {list.map(c => {
            const p = api.model.byId.get(c.personne);
            return (
              <button key={c.personne} type="button" role="radio" aria-checked={c.personne === who} onClick={() => setWho(c.personne)}
                className={`flex min-h-12 items-center gap-2.5 rounded-full border bg-surface py-1 pl-1.5 pr-4 text-[14.5px] font-medium text-ink transition ${c.personne === who ? 'border-transparent ring-2 ring-core' : 'border-line hover:border-line-2'}`}>
                {p && <Monogram p={p} size={34} />}{c.nom}
              </button>
            );
          })}
        </div>
        {chosen && <Password key={chosen.personne} value={mot} onChange={setMot} user={chosen.nom} />}
        <Problem text={error} />
        <button disabled={busy || !who || !mot} className={primary + ' w-full justify-center'}>{busy ? 'Connexion…' : 'Se connecter'}</button>
        <p className="text-center text-[12.5px] text-muted">Mot de passe oublié, ou pas encore de compte ? Demandez un lien à {keeper(api.model)}.</p>
      </>}
      {skip && <button type="button" onClick={skip} className={quiet + ' w-full justify-center'}><Eye className="size-4" />Regarder sans me connecter</button>}
    </Sheet>
  );
}

/** Arrivée par un lien d'invitation : on choisit son mot de passe. */
export function Welcome({ api, invitation, onDone, onClose }: { api: AppApi; invitation: Invitation; onDone: (personne: number) => void; onClose: () => void }) {
  const p = api.model.byId.get(invitation.personne), other = api.account && api.account.personne !== invitation.personne ? api.account : null;
  const [mot, setMot] = useState('');
  const { busy, error, run } = useTask();
  const nom = p ? signature(p) : '', own = api.account?.personne === invitation.personne;
  return (
    <Sheet title={own ? 'Changer mon mot de passe' : p ? `Bienvenue ${p.short}` : 'Bienvenue'} busy={busy} onClose={onClose}
      onSubmit={() => { if (mot.length >= MIN) void run(async () => { await comptes.accept(invitation.personne, invitation.jeton, mot); onDone(invitation.personne); }); }}>
      <p className="text-[15px] leading-relaxed text-ink-2">{own ? 'Le nouveau remplacera l’ancien. Vos autres appareils devront se reconnecter.' : 'Choisissez votre mot de passe. Il vous servira à écrire dans le carnet de famille, depuis tous vos appareils.'}</p>
      {other && <p className="rounded-2xl bg-core-soft px-4 py-3 text-[14px] text-ink">Vous êtes connecté au compte de {other.nom}. Ce lien est pour {nom || 'quelqu’un d’autre'} et ne marche qu’une fois : ne l’utilisez pas à sa place.</p>}
      <Password value={mot} onChange={setMot} user={nom} fresh />
      <p className={`text-[13px] ${mot && mot.length < MIN ? 'text-ink-2' : 'text-muted'}`}>Au moins {MIN} caractères. Personne d’autre ne peut le lire.</p>
      <Problem text={error} />
      <button disabled={busy || mot.length < MIN} className={primary + ' w-full justify-center'}>{busy ? 'Un instant…' : own ? 'Changer le mot de passe' : 'Ouvrir mon compte'}</button>
    </Sheet>
  );
}

/** Les comptes de la famille, pour la personne n° 1 : inviter, renvoyer un lien, retirer. */
export function Accounts({ api, onClose }: { api: AppApi; onClose: () => void }) {
  const { comptes: list } = useComptes();
  const [q, setQ] = useState(''), [link, setLink] = useState<{ personne: number; url: string } | null>(null), [sure, setSure] = useState<number | null>(null);
  const { busy, error, run } = useTask();
  const relatives = useMemo(() => {
    const near = households(api.model).flatMap(h => h.people);
    return [...new Set([...near, ...api.model.people.filter(p => !p.death)])];
  }, [api.model]);
  const words = norm(q).split(' ').filter(Boolean);
  const found = words.length ? relatives.filter(p => !list.some(c => c.personne === p.id) && words.every(w => p.search.includes(w))).slice(0, 6) : [];
  const invite = (p: Person) => run(async () => { setLink({ personne: p.id, url: await comptes.invite(p.id, signature(p)) }); setQ(''); });
  /** Pour soi, le lien s'ouvre aussitôt : c'est l'écran où l'on choisit son mot de passe. */
  const renew = () => run(async () => { const url = await comptes.invite(api.account!.personne, api.account!.nom); onClose(); location.hash = new URL(url).hash; });
  const state = (c: Member) => (c.invite ? `${c.actif ? 'Nouveau lien' : 'Invitation'} valable jusqu’au ${dayOf(c.invite)}` : c.actif ? 'Compte ouvert' : 'Lien périmé');
  return (
    <Sheet title="Comptes de la famille" busy={busy} onClose={onClose}>
      <p className="text-[14px] leading-relaxed text-ink-2">Chacun peut regarder avec le mot de passe de la famille. Un compte permet d’écrire.</p>
      <ul className="space-y-2">
        {list.map(c => {
          const p = api.model.byId.get(c.personne), own = c.personne === api.account?.personne;
          return (
            <li key={c.personne} className="rounded-2xl border border-line bg-paper/50 p-3">
              <div className="flex items-center gap-3">
                {p && <Monogram p={p} size={38} />}
                <div className="min-w-0 flex-1">
                  <p className="text-[14.5px] font-medium text-ink">{c.nom}{own && <span className="font-normal text-muted">, vous</span>}</p>
                  <p className="text-[12.5px] text-muted">{state(c)}</p>
                </div>
              </div>
              {link?.personne === c.personne && c.invite && <Link url={link.url} name={p?.short ?? c.nom} />}
              <div className="-mb-1.5 -ml-1 mt-1 flex flex-wrap">
                {sure === c.personne ? <>
                  <button type="button" disabled={busy} onClick={() => run(async () => { await comptes.remove(c.personne); setSure(null); })} className={quiet + ' !text-wine'}>Oui, retirer</button>
                  <button type="button" onClick={() => setSure(null)} className={quiet}>Garder</button>
                </> : <>
                  {own ? <button type="button" disabled={busy} onClick={() => void renew()} className={quiet}>Changer mon mot de passe</button>
                    : p && <button type="button" disabled={busy} onClick={() => void invite(p)} className={quiet}>{c.actif ? 'Mot de passe oublié' : 'Nouveau lien'}</button>}
                  {!own && <button type="button" onClick={() => setSure(c.personne)} className={quiet}>Retirer</button>}
                </>}
              </div>
              {sure === c.personne && <p className="mt-1 text-[12.5px] text-muted">Ses notes et ses photos resteront sur le site.</p>}
            </li>
          );
        })}
      </ul>
      <div>
        <h3 className="mb-2 text-[15px] font-semibold text-ink">Inviter quelqu’un</h3>
        <label className="flex items-center gap-3 rounded-2xl border border-line bg-paper/60 px-4 py-3 focus-within:border-line-2">
          <Search className="size-[18px] shrink-0 text-muted" />
          <input value={q} onChange={e => setQ(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') e.preventDefault(); }} placeholder="Chercher un prénom" aria-label="Chercher un prénom" autoComplete="off" className="w-full bg-transparent text-[16px] text-ink outline-none placeholder:text-muted" />
        </label>
        <div className="mt-1.5">
          {found.map(p => (
            <button key={p.id} type="button" disabled={busy} data-inviter={p.id} onClick={() => void invite(p)} className="flex min-h-12 w-full items-center gap-3 rounded-2xl px-2 text-left transition hover:bg-paper-2">
              <Monogram p={p} size={34} />
              <span className="min-w-0 flex-1 truncate text-[14.5px] font-medium text-ink">{signature(p)}<span className="ml-2 text-[12.5px] font-normal text-muted">{api.roleOf(p.id) || p.span}</span></span>
              <UserPlus className="size-4 shrink-0 text-gold" />
            </button>
          ))}
          {words.length > 0 && !found.length && <p className="px-2 py-2 text-[13.5px] text-muted">Personne de ce nom sans compte.</p>}
        </div>
      </div>
      <Problem text={error} />
    </Sheet>
  );
}

function Link({ url, name }: { url: string; name: string }) {
  const [copied, setCopied] = useState(false);
  const share = 'share' in navigator;
  return (
    <div className="mt-3 rounded-2xl bg-core-soft p-3">
      <p className="text-[13.5px] leading-snug text-ink">Envoyez ce lien à {name}, avec le mot de passe de la famille. Il marche une seule fois et ne sera plus affiché.</p>
      <input readOnly value={url} aria-label="Lien d’invitation" onFocus={e => e.target.select()} className="mt-2 w-full truncate rounded-xl border border-line bg-surface px-3 py-2 text-[13px] text-ink-2 outline-none" />
      <div className="mt-2 flex flex-wrap gap-1">
        <button type="button" className={primary} onClick={() => void navigator.clipboard.writeText(url).then(() => setCopied(true), () => setCopied(false))}>
          {copied ? <Check className="size-4" /> : <Copy className="size-4" />}{copied ? 'Copié' : 'Copier le lien'}
        </button>
        {share && <button type="button" className={quiet} onClick={() => void navigator.share({ title: 'Archives familiales', url }).catch(() => {})}><Share2 className="size-4" />Partager</button>}
      </div>
    </div>
  );
}
