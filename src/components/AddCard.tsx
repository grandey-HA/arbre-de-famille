import { useEffect, useState } from 'react';
import { Pencil, Plus, Trash2, UserPlus, X } from 'lucide-react';
import type { AppApi } from '../App';
import { FIRST_ADDED, around, type AddedCard, type Civil, type NewCard } from '../lib/added';
import { carnet } from '../lib/carnet';
import { frDate, parseDate } from '../lib/dates';
import { deName } from '../lib/kinship';
import type { Model } from '../lib/model';
import { CARD_H, CARD_W, px, py } from '../lib/treeGeometry';
import { Dialog, Problem, dayOf, field, primary, quiet, useTask } from './Carnet';

export type Where = 'haut' | 'bas' | 'gauche' | 'droite';
/** Seule la personne n° 1 ajoute des fiches (le serveur le vérifie aussi). */
export const canAdd = (api: Pick<AppApi, 'account'>) => !!api.account?.admin;

const POINTS: { where: Where; label: string; x: number; y: number }[] = [
  { where: 'haut', label: 'Ajouter un parent', x: CARD_W / 2, y: 0 },
  { where: 'bas', label: 'Ajouter un enfant', x: CARD_W / 2, y: CARD_H },
  { where: 'gauche', label: 'Ajouter un conjoint, un frère ou une sœur', x: 0, y: CARD_H / 2 },
  { where: 'droite', label: 'Ajouter un conjoint, un frère ou une sœur', x: CARD_W, y: CARD_H / 2 },
];

/** Les « + » autour de la carte survolée à la souris. À part de l'arbre, pour ne pas le redessiner à chaque survol. */
export function AddPoints({ model, container, onAdd }: { model: Model; container: React.RefObject<HTMLElement | null>; onAdd: (id: number, where: Where) => void }) {
  const [id, setId] = useState<number | null>(null);
  useEffect(() => {
    const c = container.current;
    if (!c) return;
    const over = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') return;
      const el = e.target as HTMLElement;
      if (el.closest('.adders')) return;
      const card = e.buttons ? null : el.closest<HTMLElement>('.person[data-id]');
      setId(card ? +card.dataset.id! : null);
    };
    const leave = () => setId(null);
    c.addEventListener('pointerover', over);
    c.addEventListener('pointerleave', leave);
    return () => { c.removeEventListener('pointerover', over); c.removeEventListener('pointerleave', leave); };
  }, [container]);
  const p = id ? model.byId.get(id) : null;
  if (!p?.pos) return null;
  const full = around(model, p.id).parents.length === 2;
  return (
    <div className="adders pointer-events-none absolute" style={{ left: px(p.pos.x) - CARD_W / 2, top: py(p.pos.row) - CARD_H / 2, width: CARD_W, height: CARD_H }}>
      {POINTS.filter(a => a.where !== 'haut' || !full).map(a => (
        <button key={a.where} type="button" tabIndex={-1} onClick={() => { setId(null); onAdd(p.id, a.where); }}
          aria-label={`${a.label} : ${p.full}`} title={a.label} style={{ left: a.x, top: a.y }}
          className="adder pointer-events-auto absolute grid size-[21px] place-items-center rounded-full border border-surface bg-ink text-paper shadow-card outline-none hover:bg-gold">
          <Plus className="size-3" strokeWidth={2.8} />
        </button>
      ))}
    </div>
  );
}

const LINK: Record<Where, NewCard['lien']> = { haut: 'parent', bas: 'enfant', gauche: 'conjoint', droite: 'conjoint' };
const SEXES: Record<NewCard['lien'], [string, string]> = { parent: ['Père', 'Mère'], enfant: ['Fils', 'Fille'], fratrie: ['Frère', 'Sœur'], conjoint: ['Homme', 'Femme'] };
const DATES = ['naissance', 'mariage', 'deces'] as const;

/** Formulaire d'une nouvelle fiche, ou correction d'une fiche ajoutée (`card`). */
export function CardForm({ api, id, where = 'bas', card, onClose }: { api: AppApi; id: number; where?: Where; card?: AddedCard; onClose: () => void }) {
  const { model } = api, p = model.byId.get(id)!, name = (i: number) => model.byId.get(i)?.short ?? '';
  const [near] = useState(() => around(model, id));
  const siblings = model.families.find(f => !f.adoption && f.enfants.includes(id))?.enfants.filter(i => i !== id) ?? [];
  const [lien, setLien] = useState<NewCard['lien']>(card?.lien ?? LINK[where]);
  const [sexe, setSexe] = useState<'M' | 'F'>(() => card?.sexe ?? (lien === 'conjoint' ? (p.sex === 'M' ? 'F' : 'M') : lien === 'parent' && near.parents.some(i => model.byId.get(i)!.sex === 'M') ? 'F' : 'M'));
  const [avec, setAvec] = useState<number | null>(near.partners[0] ?? null);
  const [communs, setCommuns] = useState(false);
  const [union, setUnion] = useState<Civil['union']>(card?.union ?? 'marie');
  const [t, setT] = useState({
    prenom: card?.prenom ?? '', naissance: frDate(card?.naissance), naissance_lieu: card?.naissance_lieu ?? '',
    mariage: frDate(card?.mariage), mariage_lieu: card?.mariage_lieu ?? '', deces: frDate(card?.deces), deces_lieu: card?.deces_lieu ?? '',
  });
  /** Nom proposé tant qu'on n'a rien tapé : celui du père, ou de la fratrie. */
  const father = [id, avec].find(i => i && model.byId.get(i)!.sex === 'M');
  const guess = lien === 'fratrie' || (lien === 'parent' && sexe === 'M') ? p.last : lien === 'enfant' ? model.byId.get(father ?? id)!.last : '';
  const [typed, setTyped] = useState<string | null>(card?.nom ?? null), nom = typed ?? guess;
  const { busy, error, run } = useTask();

  const dates = Object.fromEntries(DATES.map(k => [k, parseDate(t[k])])) as Record<(typeof DATES)[number], string | null>;
  const unread = (k: (typeof DATES)[number]) => dates[k] === null;
  const showUnion = lien === 'conjoint', married = showUnion && union === 'marie';
  const blocked = !t.prenom.trim() || unread('naissance') || unread('deces') || (married && unread('mariage'));

  const submit = () => run(async () => {
    const civil: Civil = {
      prenom: t.prenom, nom, sexe, naissance: dates.naissance ?? '', naissance_lieu: t.naissance_lieu, deces: dates.deces ?? '', deces_lieu: t.deces_lieu,
      union, mariage: (married && dates.mariage) || '', mariage_lieu: married ? t.mariage_lieu : '',
    };
    if (card) await carnet.editCard(card.id, civil);
    else {
      const f = await carnet.addCard({ ...civil, de: id, lien, cote: where === 'gauche' ? 'gauche' : 'droite', avec: lien === 'enfant' ? avec : null, communs: showUnion && communs });
      api.openPerson(f.personne, { reveal: true });
    }
    onClose();
  });

  const set = (k: keyof typeof t) => (e: React.ChangeEvent<HTMLInputElement>) => setT({ ...t, [k]: e.target.value });
  // Rendu par appel, pas en composant : le champ garde le curseur à chaque frappe.
  const event = (k: (typeof DATES)[number], title: string) => (
    <fieldset key={k}>
      <legend className="mb-1.5 text-[13px] font-medium text-ink-2">{title}</legend>
      <div className="grid grid-cols-[2fr_3fr] gap-2">
        <input value={t[k]} onChange={set(k)} maxLength={40} placeholder="Date" aria-label={title + ' : date'} aria-invalid={unread(k)} className={field + (unread(k) ? ' !border-wine' : '')} />
        <input value={t[`${k}_lieu`]} onChange={set(`${k}_lieu`)} maxLength={160} placeholder="Lieu" aria-label={title + ' : lieu'} list="lieux-connus" className={field} />
      </div>
      {unread(k) && <p role="alert" className="mt-1.5 text-[13px] text-wine">Date illisible. Exemples : 12/03/1954, mars 1954, vers 1920.</p>}
    </fieldset>
  );
  const title = card ? 'Corriger la fiche' : lien === 'parent' ? 'Un parent ' + deName(p.short) : lien === 'enfant' ? 'Un enfant ' + deName(p.short) : 'À côté ' + deName(p.short);

  return (
    <Dialog label={title} onClose={() => { if (!busy) onClose(); }}>
      <form onClick={e => e.stopPropagation()} onSubmit={e => { e.preventDefault(); if (!blocked) void submit(); }}
        className="max-h-[92dvh] w-full max-w-md space-y-4 overflow-y-auto rounded-t-[28px] border border-line bg-surface p-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] shadow-float sm:rounded-[28px]">
        <div className="flex items-start justify-between gap-3">
          <h2 className="font-display text-2xl font-semibold leading-tight tracking-tight text-ink">{title}</h2>
          <button type="button" onClick={onClose} disabled={busy} aria-label="Fermer" className="-mr-2 -mt-1 grid size-11 place-items-center rounded-full text-muted hover:bg-paper-2 hover:text-ink"><X className="size-5" /></button>
        </div>
        {!card && (where === 'gauche' || where === 'droite') && (
          <Choice label="Lien" value={lien} onChange={v => { setLien(v); setSexe(v === 'conjoint' && p.sex === 'M' ? 'F' : 'M'); }} options={[['conjoint', 'Conjoint(e)'], ['fratrie', 'Frère ou sœur']]} />
        )}
        <Choice label="Sexe" value={sexe} onChange={setSexe} options={[['M', SEXES[lien][0]], ['F', SEXES[lien][1]]]} />
        <div className="grid grid-cols-2 gap-2">
          <input autoFocus value={t.prenom} onChange={set('prenom')} maxLength={120} placeholder="Prénom" aria-label="Prénom" required className={field} />
          <input value={nom} onChange={e => setTyped(e.target.value)} maxLength={120} placeholder="Nom" aria-label="Nom" className={field} />
        </div>
        {!card && lien === 'enfant' && near.partners.length > 0 && (
          <Choice label="Autre parent" shown value={avec ?? 0} onChange={v => setAvec(v || null)} options={[...near.partners.map((i): [number, string] => [i, name(i)]), [0, 'Inconnu']]} />
        )}
        {!card && lien === 'parent' && siblings.length > 0 && (
          <p className="text-[13px] text-muted">{sexe === 'M' ? 'Il sera aussi le père ' : 'Elle sera aussi la mère '}{list(siblings.map(i => deName(name(i))))}.</p>
        )}
        {showUnion && <Choice label="Union" value={union} onChange={setUnion} options={[['marie', 'Mariés'], ['couple', 'En couple']]} />}
        {!card && showUnion && near.alone.length > 0 && (
          <label className="flex min-h-11 items-center gap-3 text-[14px] text-ink-2">
            <input type="checkbox" checked={communs} onChange={e => setCommuns(e.target.checked)} className="size-5 accent-[var(--gold)]" />
            Aussi parent {list(near.alone.map(i => deName(name(i))))}
          </label>
        )}
        {event('naissance', 'Naissance')}
        {married && event('mariage', 'Mariage')}
        {event('deces', 'Décès')}
        <datalist id="lieux-connus">{placesOf(model).map(l => <option key={l} value={l} />)}</datalist>
        <button disabled={busy || blocked} className={primary + ' w-full justify-center'}>{busy ? 'Envoi…' : card ? 'Enregistrer' : 'Ajouter à l’arbre'}</button>
        <Problem text={error} />
        {!card && <p className="text-center text-[12.5px] text-muted">Seul le prénom est obligatoire. Toute la famille verra cette fiche.</p>}
      </form>
    </Dialog>
  );
}

const list = (a: string[]) => (a.length > 1 ? a.slice(0, -1).join(', ') + ' et ' + a.at(-1) : a[0]);
const placesOf = (m: Model) => [...new Set(m.people.flatMap(p => [p.birth?.lieu, p.death?.lieu]).filter((l): l is string => !!l))].sort((a, b) => a.localeCompare(b, 'fr'));

function Choice<T extends string | number>({ label, value, options, onChange, shown = false }: { label: string; value: T; options: [T, string][]; onChange: (v: T) => void; shown?: boolean }) {
  return (
    <div role="radiogroup" aria-label={label}>
      {shown && <p className="mb-1.5 text-[13px] font-medium text-ink-2">{label}</p>}
      <div className="flex flex-wrap gap-1 rounded-2xl bg-paper-2 p-1">
        {options.map(([v, text]) => (
          <button key={v} type="button" role="radio" aria-checked={v === value} onClick={() => onChange(v)}
            className={`min-h-10 flex-1 rounded-xl px-3 text-[14px] font-medium transition ${v === value ? 'bg-surface text-ink shadow-card' : 'text-muted hover:text-ink'}`}>{text}</button>
        ))}
      </div>
    </div>
  );
}

/** Sur une fiche ajoutée : qui l'a écrite, et de quoi la corriger si c'est vous. */
export function AddedBy({ api, id }: { api: AppApi; id: number }) {
  const card = id >= FIRST_ADDED ? carnet.cardOf(id) : null;
  const [editing, setEditing] = useState(false), [sure, setSure] = useState(false);
  const { busy, error, run } = useTask();
  if (!card) return null;
  return (
    <div className="mt-5 rounded-2xl bg-paper-2/70 px-4 py-3 text-[13.5px] text-ink-2">
      <p className="flex items-center gap-2.5"><UserPlus className="size-4 shrink-0 text-gold" />Ajoutée par {card.par}, le {dayOf(card.date)}</p>
      {carnet.mine(card) && (
        <div className="-mb-1.5 -ml-3 mt-1 flex flex-wrap">
          {sure ? <>
            <button disabled={busy} onClick={() => run(async () => { await carnet.removeCard(card.id); api.closePerson(); })} className={quiet + ' !text-wine'}>Oui, supprimer</button>
            <button onClick={() => setSure(false)} className={quiet}>Garder</button>
          </> : <>
            <button onClick={() => setEditing(true)} className={quiet}><Pencil className="size-3.5" />Corriger</button>
            <button onClick={() => setSure(true)} className={quiet}><Trash2 className="size-3.5" />Supprimer</button>
          </>}
        </div>
      )}
      <Problem text={error} />
      {editing && <CardForm api={api} id={id} card={card} onClose={() => setEditing(false)} />}
    </div>
  );
}
