// Jeton de session, partagé par middleware.js et les fonctions du carnet.
export const COOKIE = 'arbre_session';

export async function token(password) {
  const data = new TextEncoder().encode((process.env.AUTH_SECRET ?? 'arbre') + ':' + password);
  const hash = await crypto.subtle.digest('SHA-256', data);
  return [...new Uint8Array(hash)].map(b => b.toString(16).padStart(2, '0')).join('');
}

/** Jeton attendu ; `null` tant qu'aucun mot de passe n'est posé. */
export const expected = async () => (process.env.SITE_PASSWORD ? token(process.env.SITE_PASSWORD) : null);

export function same(a, b) {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

export function cookie(req, name) {
  const m = (req.headers.get('cookie') ?? '').match(new RegExp('(?:^|;\\s*)' + name + '=([^;]+)'));
  return m ? decodeURIComponent(m[1]) : '';
}

/** Le middleware ferme déjà /api ; les fonctions revérifient, pour ne jamais dépendre d'un seul verrou. */
export const secured = handler => async req => {
  const key = await expected();
  if (!key || !same(cookie(req, COOKIE), key))
    return new Response('Authentification requise', { status: 401, headers: { 'cache-control': 'no-store' } });
  return handler(req);
};
