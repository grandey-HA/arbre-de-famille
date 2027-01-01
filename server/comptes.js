// Comptes personnels : lire le site demande le mot de passe de la famille, y écrire demande un compte.
// La personne n° 1 invite ; chacun choisit son mot de passe par un lien à usage unique. Rien n'est gardé en clair.
// Fichier privé `comptes.json` : { secret, suite, comptes: [{ personne, nom, serie, mot, invitation, echecs }] }.
import { createHmac, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { Refused, body, clean, guard, hash, journal, personId, reply } from './outils.js';
import { cookie } from './session.js';

/** La personne n° 1 tient l'arbre : elle seule invite, retire un compte et ajoute des fiches. */
export const OWNER = 1;
const COOKIE = 'compte', DAY = 86400_000, YEAR = 365 * DAY, INVITE = 14 * DAY;
export const MIN_MOT = 8;
const MAX_MOT = 200, TRIES = 5, PAUSE = 15 * 60_000;

const derive = promisify(scrypt);
const COST = { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
const seal = async mot => { const sel = randomBytes(16).toString('hex'); return { sel, cle: (await derive(mot, sel, 32, COST)).toString('hex') }; };
const equal = (a, b) => { const x = Buffer.from(a), y = Buffer.from(b); return x.length === y.length && timingSafeEqual(x, y); };
const opens = async (mot, kept) => equal((await derive(mot, kept.sel, 32, COST)).toString('hex'), kept.cle);

const setCookie = (value, age) => `${COOKIE}=${value}; Path=/; Max-Age=${age}; HttpOnly; Secure; SameSite=Lax`;
const face = a => ({ personne: a.personne, nom: a.nom, admin: a.personne === OWNER });

export function createComptes(store) {
  const file = journal(store, 'comptes.json', () => ({ version: 1, secret: '', suite: 0, comptes: [] }));
  const find = (d, id) => d.comptes.find(a => a.personne === id);
  const sign = (d, text) => createHmac('sha256', d.secret).update(text).digest('base64url');
  /** Série neuve : les cookies signés avec l'ancienne ne valent plus rien, même après un retrait. */
  const renew = (d, a) => { a.serie = ++d.suite; };
  const session = (d, a) => { const text = `${a.personne}.${a.serie}.${Date.now() + YEAR}`; return setCookie(`${text}.${sign(d, text)}`, YEAR / 1000); };

  function reader(d, req) {
    let given = '';
    try { given = cookie(req, COOKIE); } catch { return null; } // cookie mal formé
    const m = given.match(/^((\d+)\.(\d+)\.(\d+))\.([\w-]+)$/);
    if (!m || !d.secret || !equal(m[5], sign(d, m[1])) || +m[4] < Date.now()) return null;
    const a = find(d, +m[2]);
    return a?.mot && a.serie === +m[3] ? face(a) : null;
  }
  const view = (d, moi) => ({
    moi,
    comptes: d.comptes.filter(a => a.mot || moi?.admin).map(a => ({
      personne: a.personne, nom: a.nom, ...(moi?.admin ? { actif: !!a.mot, invite: a.invitation && a.invitation.expire > Date.now() ? new Date(a.invitation.expire).toISOString() : null } : {}),
    })),
  });

  async function invite({ personne, nom }) {
    const id = personId(personne), name = clean(nom, 120);
    if (!name) throw new Refused(400, 'Il manque le nom.');
    const jeton = randomBytes(24).toString('base64url');
    await file.change(d => {
      d.secret ||= randomBytes(32).toString('hex');
      let a = find(d, id);
      if (!a) d.comptes.push(a = { personne: id, mot: null, serie: ++d.suite, cree: new Date().toISOString() });
      a.nom = name;
      a.invitation = { empreinte: hash(jeton), expire: Date.now() + INVITE };
    });
    return jeton;
  }

  const actions = {
    async entrer(o) {
      const id = personId(o.personne), wrong = () => new Refused(403, 'Mot de passe incorrect.');
      // L'essai est compté avant d'être vérifié : des demandes lancées ensemble ne passent pas entre les mailles.
      const kept = await file.change(d => {
        const a = find(d, id);
        if (!a?.mot) throw wrong();
        const e = a.echecs && a.echecs.depuis + PAUSE > Date.now() ? a.echecs : { nombre: 0 };
        if (e.nombre >= TRIES) throw new Refused(429, 'Trop d’essais. Réessayez dans un quart d’heure.');
        a.echecs = { nombre: e.nombre + 1, depuis: Date.now() };
        return a.mot;
      });
      if (!(await opens(typeof o.mot === 'string' ? o.mot.slice(0, MAX_MOT) : '', kept))) throw wrong();
      return file.change(d => {
        const a = find(d, id);
        if (a?.mot?.cle !== kept.cle) throw wrong(); // changé ou retiré pendant la vérification
        delete a.echecs;
        return reply(view(d, face(a)), 200, session(d, a));
      });
    },
    async accepter(o) {
      const id = personId(o.personne), dead = () => new Refused(403, 'Ce lien ne marche plus. Demandez-en un nouveau à la personne qui tient l’arbre.');
      const check = d => {
        const a = find(d, id), i = a?.invitation;
        if (!i || typeof o.jeton !== 'string' || !equal(hash(o.jeton), i.empreinte) || i.expire < Date.now()) throw dead();
        return a;
      };
      check(await file.load());
      if (typeof o.mot !== 'string' || o.mot.length < MIN_MOT || o.mot.length > MAX_MOT) throw new Refused(400, `Choisissez au moins ${MIN_MOT} caractères.`);
      const mot = await seal(o.mot);
      return file.change(d => {
        const a = check(d);
        a.mot = mot;
        a.invitation = null;
        delete a.echecs;
        renew(d, a);
        return reply(view(d, face(a)), 200, session(d, a));
      });
    },
    sortir: async () => reply(view(await file.load(), null), 200, setCookie('', 0)),
    async inviter(o, moi) {
      const jeton = await invite(o);
      return reply({ jeton, ...view(await file.load(), moi) }, 201);
    },
    async retirer(o, moi) {
      const id = personId(o.personne);
      if (id === OWNER) throw new Refused(400, 'Votre propre compte ne se retire pas.');
      return reply(await file.change(d => { d.comptes = d.comptes.filter(a => a.personne !== id); return view(d, moi); }));
    },
  };
  const RESERVED = ['inviter', 'retirer'];

  return {
    /** Crée un lien d'invitation ; sur votre ordinateur, `npm run carnet -- inviter` s'en sert pour ouvrir le premier compte. */
    invite,
    who: async req => reader(await file.load(), req),
    route: guard('comptes', async req => {
      if (req.method === 'GET') { const d = await file.load(); return reply(view(d, reader(d, req))); }
      if (req.method !== 'POST') throw new Refused(405, 'Méthode refusée.');
      const o = await body(req);
      if (!Object.hasOwn(actions, o.action)) throw new Refused(400, 'Demande inconnue.');
      let moi = null;
      if (RESERVED.includes(o.action)) {
        moi = reader(await file.load(), req);
        if (!moi) throw new Refused(401, 'Connectez-vous d’abord.');
        if (!moi.admin) throw new Refused(403, 'Seule la personne qui tient l’arbre gère les comptes.');
      }
      return actions[o.action](o, moi);
    }),
  };
}
