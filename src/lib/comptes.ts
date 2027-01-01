// Comptes personnels (server/comptes.js). La session est un cookie que la page ne peut pas lire : c'est le site qui dit qui est connecté.
import { call, json } from './api';

export interface Account { personne: number; nom: string; admin: boolean }
/** `actif` et `invite` (date limite du lien) ne sont donnés qu'à la personne qui tient l'arbre. */
export interface Member { personne: number; nom: string; actif?: boolean; invite?: string | null }
interface View { moi: Account | null; comptes: Member[] }
interface State extends View { ready: boolean; error: string }

const URL_ = '/api/comptes';
let state: State = { ready: false, error: '', moi: null, comptes: [] };
const listeners = new Set<() => void>();

function set({ moi, comptes }: View) {
  // Même compte : on garde l'objet, sinon toute l'appli se redessinerait à chaque retour.
  const same = JSON.stringify(moi) === JSON.stringify(state.moi);
  state = { ready: true, error: '', moi: same ? state.moi : moi, comptes };
  listeners.forEach(f => f());
}
const act = async <T extends View>(body: object) => { const got = await call<T>(URL_, json('POST', body)); set(got); return got; };

export const comptes = {
  state: () => state,
  subscribe(f: () => void) { listeners.add(f); return () => { listeners.delete(f); }; },
  async load() {
    try { set(await call<View>(URL_)); } catch (e) { state = { ...state, error: (e as Error).message }; listeners.forEach(f => f()); }
  },
  /** Cette personne a-t-elle déjà choisi son mot de passe ? */
  has: (personne: number) => state.comptes.some(c => c.personne === personne && c.actif !== false),
  signIn: (personne: number, mot: string) => act({ action: 'entrer', personne, mot }),
  accept: (personne: number, jeton: string, mot: string) => act({ action: 'accepter', personne, jeton, mot }),
  signOut: () => act({ action: 'sortir' }),
  async invite(personne: number, nom: string, site = location.origin) {
    const { jeton } = await act<View & { jeton: string }>({ action: 'inviter', personne, nom });
    return `${site}/#/invitation/${personne}/${jeton}`;
  },
  remove: (personne: number) => act({ action: 'retirer', personne }),
};

export interface Invitation { personne: number; jeton: string }
export function readInvitation(hash: string): Invitation | null {
  const m = hash.match(/^#\/invitation\/([1-9]\d*)\/([\w-]+)$/);
  return m && { personne: +m[1], jeton: m[2] };
}
