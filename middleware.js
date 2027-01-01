// Vercel Routing Middleware : tout le site (données familiales, scans d'actes)
// est derrière un mot de passe. Il s'exécute avant le cache, sur chaque requête.
//
// Variables d'environnement (Vercel → Settings → Environment Variables) :
//   SITE_PASSWORD  mot de passe de la famille (obligatoire : sans lui, le site reste fermé)
//   AUTH_SECRET    sel du jeton de session (facultatif ; changer la valeur déconnecte tout le monde)
import { next } from '@vercel/functions';
import { COOKIE, cookie, expected, same, token } from './server/session.js';

export const config = {
  matcher: ['/((?!icon\\.svg|apple-touch-icon\\.png|manifest\\.webmanifest).*)'],
};

const LOGIN = '/__connexion';
const LOGOUT = '/__deconnexion';
const YEAR = 31536000;

const redirect = (location, session, age) => new Response(null, { status: 303, headers: {
  location, 'cache-control': 'no-store', 'set-cookie': `${COOKIE}=${session}; Path=/; Max-Age=${age}; HttpOnly; Secure; SameSite=Lax`,
} });

const safeNext = (v) => (v && v.startsWith('/') && !v.startsWith('//') ? v : '/');

export default async function middleware(req) {
  const url = new URL(req.url);
  if (!process.env.SITE_PASSWORD) return page('Le site n’est pas encore ouvert.', '', 503, false);

  if (url.pathname === LOGOUT) return redirect('/', '', 0);

  const key = await expected();
  if (same(cookie(req, COOKIE), key)) {
    if (url.pathname === LOGIN) return Response.redirect(new URL('/', url), 303);
    return next({ headers: { 'x-robots-tag': 'noindex, nofollow' } });
  }

  if (url.pathname === LOGIN && req.method === 'POST') {
    const form = await req.formData().catch(() => null);
    const given = String(form?.get('password') ?? '');
    const to = safeNext(String(form?.get('next') ?? '/'));
    if (same(await token(given), key)) return redirect(to, key, YEAR);
    await new Promise(r => setTimeout(r, 800)); // freine les essais en série
    return page('Mot de passe incorrect.', to, 401);
  }

  // Les fichiers (données, scans) répondent 401 ; les pages affichent le formulaire.
  const isPage = req.method === 'GET' && (req.headers.get('accept') ?? '').includes('text/html');
  if (!isPage) return new Response('Authentification requise', { status: 401, headers: { 'cache-control': 'no-store' } });
  return page('', url.pathname + url.search, 401);
}

function page(error, to, status, form = true) {
  const esc = (s) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const html = `<!doctype html><html lang="fr"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="robots" content="noindex,nofollow"><meta name="theme-color" content="#f6f1e7">
<link rel="icon" href="/icon.svg"><link rel="apple-touch-icon" href="/apple-touch-icon.png">
<title>Archives familiales</title>
<style>
*{box-sizing:border-box}html,body{height:100%;margin:0}
body{display:grid;place-items:center;padding:24px;background:#f6f1e7;color:#1d2433;font:16px/1.5 -apple-system,system-ui,sans-serif}
@media (prefers-color-scheme:dark){body{background:#14181f;color:#ece6da}.card{background:#1d222b!important;border-color:#2c333e!important}input{background:#14181f!important;color:#ece6da!important;border-color:#3a4250!important}p{color:#a9b0bd!important}}
.card{width:100%;max-width:380px;background:#fffdf8;border:1px solid #e6dccb;border-radius:28px;padding:36px 30px;box-shadow:0 30px 60px -25px rgba(60,40,10,.35)}
h1{font:600 32px/1.1 "Iowan Old Style",Georgia,serif;margin:18px 0 6px;letter-spacing:-.01em}
p{margin:0 0 22px;color:#5d6473;font-size:15px}
input{width:100%;font-size:17px;padding:14px 16px;border-radius:14px;border:1px solid #d9cdb8;background:#faf6ee;outline:none}
input:focus{border-color:#a8781f}
button{margin-top:12px;width:100%;font:600 16px system-ui;padding:14px;border:0;border-radius:999px;background:#1d2433;color:#f6f1e7;cursor:pointer}
@media (prefers-color-scheme:dark){button{background:#ece6da;color:#14181f}}
.err{color:#b23a48!important;margin:12px 0 0;font-size:14px}
</style></head><body><main class="card">
<img src="/icon.svg" width="56" height="56" alt="">
<h1>Archives familiales</h1>
<p>Site privé.${form ? ' Entrez le mot de passe de votre famille.' : ''}</p>
${form ? `<form method="post" action="${LOGIN}">
<input type="password" name="password" autocomplete="current-password" placeholder="Mot de passe" autofocus required aria-label="Mot de passe">
<input type="hidden" name="next" value="${esc(to)}">
<script>document.querySelector('[name=next]').value+=location.hash</script>
<button>Entrer</button>
${error ? `<p class="err" role="alert">${esc(error)}</p>` : ''}
</form>` : `<p class="err">${esc(error)}</p>`}
</main></body></html>`;
  return new Response(html, { status, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-robots-tag': 'noindex, nofollow' } });
}
