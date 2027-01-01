// Dates GEDCOM → français. Ex. « BEF 4 OCT 1937 » → « avant le 4 octobre 1937 ».
const MONTHS = 'JAN FEB MAR APR MAY JUN JUL AUG SEP OCT NOV DEC'.split(' ');
const MOIS = 'janvier février mars avril mai juin juillet août septembre octobre novembre décembre'.split(' ');
const MOIS_COURT = 'janv. févr. mars avr. mai juin juil. août sept. oct. nov. déc.'.split(' ');

export function year(g?: string | null): number | null {
  const m = g?.match(/(\d{4})\s*$/);
  return m ? +m[1] : null;
}

/** Année d'une union ; « 1996 ? » quand elle reste à vérifier. */
export function yearLabel(g?: string | null): string {
  const y = year(g);
  return y ? y + (isApprox(g) ? ' ?' : '') : '';
}

export function isApprox(g?: string | null) {
  return !!g && /^(ABT|BEF|AFT|EST|CAL)/.test(g);
}

export function frDate(g?: string | null, short = false): string {
  if (!g) return '';
  const names = short ? MOIS_COURT : MOIS;
  let t = g.replace(/\b([A-Z]{3})\b/g, m => {
    const i = MONTHS.indexOf(m);
    return i >= 0 ? names[i] : m;
  });
  t = t.replace(/^ABT /, 'vers ').replace(/^EST /, 'vers ').replace(/^CAL /, 'vers ')
    .replace(/^BEF /, 'avant le ').replace(/^AFT /, 'après le ');
  t = t.replace(/^(avant|après) le (\D)/, '$1 $2'); // « avant juin 1923 »
  t = t.replace(/^(avant|après) le (\d{4})$/, '$1 $2');
  t = t.replace(/^1 /, '1er ').replace(/ le 1 /, ' le 1er ');
  return t;
}

/** Date tapée à la main (« 12/03/1954 », « 12 mars 1954 », « vers 1920 ») → GEDCOM ; `null` si elle est illisible. */
export function parseDate(text: string): string | null {
  let t = text.trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ');
  if (!t) return '';
  const prefix = [['ABT', /^(vers|v\.|env\.?|environ|~) ?/], ['BEF', /^(avant|av\.)( le)? /], ['AFT', /^(apres|ap\.)( le)? /]] as const;
  const p = prefix.find(([, r]) => r.test(t));
  if (p) t = t.replace(p[1], '');
  const num = t.match(/^(?:(\d{1,2})[/. -])?(\d{1,2})[/. -](\d{4})$/), word = t.match(/^(?:(\d{1,2})(?:er)? )?([a-z]+) (\d{4})$/), alone = t.match(/^(\d{4})$/);
  const plain = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const m = num ? +num[2] : word ? MOIS.findIndex(x => plain(x) === word[2]) + 1 : 0;
  const d = +((num ?? word)?.[1] ?? 0), y = +((num ?? word)?.[3] ?? alone?.[1] ?? 0);
  if (y < 1000 || y > 2100 || (!alone && (m < 1 || m > 12)) || ((num ?? word)?.[1] && (d < 1 || d > new Date(Date.UTC(y, m, 0)).getUTCDate()))) return null;
  return [p?.[0], d || '', m ? MONTHS[m - 1] : '', y].filter(Boolean).join(' ');
}

/** Valeur triable (AAAAMMJJ) ; les dates partielles se rangent en début de période. */
export function sortKey(g?: string | null): number {
  if (!g) return 0;
  const y = year(g) ?? 0;
  const m = g.match(/\b([A-Z]{3})\b(?=\s+\d{4})/);
  const mi = m ? MONTHS.indexOf(m[1]) + 1 : 0;
  const d = g.match(/(?:^|\s)(\d{1,2})\s+[A-Z]{3}\s+\d{4}/);
  return y * 10000 + mi * 100 + (d ? +d[1] : 0);
}

function parseExact(g?: string | null) {
  const p = g?.match(/^(\d{1,2}) ([A-Z]{3}) (\d{4})$/);
  if (!p) return;
  const m = MONTHS.indexOf(p[2]);
  if (m >= 0) return new Date(Date.UTC(+p[3], m, +p[1]));
}

/** Âge au décès (mois et jours sous 5 ans). */
export function ageAtDeath(b?: string | null, d?: string | null): string {
  const start = parseExact(b), end = parseExact(d);
  if (!start || !end || end < start) return '';
  const y = start.getUTCFullYear(), m = start.getUTCMonth(), day = start.getUTCDate();
  const plus = (n: number) => Date.UTC(y, m + n, Math.min(day, new Date(Date.UTC(y, m + n + 1, 0)).getUTCDate()));
  let n = 12 * (end.getUTCFullYear() - y) + end.getUTCMonth() - m;
  if (plus(n) > +end) n--;
  const years = Math.floor(n / 12), months = n % 12, days = (+end - plus(n)) / 86400000;
  const a = years ? years + (years === 1 ? ' an' : ' ans') : '';
  if (years >= 5) return a;
  return [a, months ? months + ' mois' : '', days ? days + (days === 1 ? ' jour' : ' jours') : ''].filter(Boolean).join(' ') || 'moins d’un jour';
}

export function place(l?: string | null) {
  return (l ?? '').replace(/, France$/, '');
}
