import { isApprox, year } from './dates';
import { when } from './journey';
import type { Family, Model } from './model';

/** Ce que la rivière lit du modèle. */
export type RiverModel = Pick<Model, 'people' | 'byId' | 'families' | 'events'>;

/** Durée d'une vie, en années. `fromSure`, `toSure` : la date vient d'un acte, sinon elle est estimée. */
export interface Life { id: number; from: number; to: number; fromSure: boolean; toSure: boolean; living: boolean }

const parentsOf = (f: Family) => [f.parent1, f.parent2].filter((i): i is number => !!i);
const mean = (l: number[]) => l.reduce((a, b) => a + b, 0) / l.length;

/** Vies datées. Sans acte de naissance, l'année est estimée d'après les enfants, le mariage, la fratrie, les parents ou le conjoint. */
export function spansOf(m: RiverModel, now: number): Map<number, Life> {
  const born = new Map<number, number>(), sure = new Set<number>();
  for (const p of m.people) if (year(p.birth?.date_gedcom)) { born.set(p.id, when(p.birth!.date_gedcom)); if (!isApprox(p.birth!.date_gedcom)) sure.add(p.id); }
  const own = new Map<number, Family[]>(), origin = new Map<number, Family[]>();
  for (const f of m.families) if (!f.adoption) {
    for (const p of parentsOf(f)) own.set(p, [...(own.get(p) ?? []), f]);
    for (const k of f.enfants) origin.set(k, [...(origin.get(k) ?? []), f]);
  }
  const dates = new Map(m.people.map(p => [p.id, m.events(p.id).filter(e => e.kind !== 'deces' && e.kind !== 'naissance' && year(e.date)).map(e => when(e.date))]));
  const known = (ids: number[]) => ids.flatMap(i => born.get(i) ?? []);
  const guess = (id: number, woman: boolean): number | null => {
    const mine = own.get(id) ?? [], from = origin.get(id) ?? [];
    const kids = known(mine.flatMap(f => f.enfants)), weds = mine.flatMap(f => (year(f.mariage?.date_gedcom) ? [when(f.mariage!.date_gedcom)] : []));
    // Une mère ou un époux n'est jamais donné pour plus jeune que 18 ans.
    const cap = Math.min(...kids.map(k => k - 18), ...weds.map(w => w - 18), ...dates.get(id)!);
    const one = kids.length ? Math.min(...kids) - (woman ? 26 : 30) : weds.length ? Math.min(...weds) - (woman ? 24 : 27) : null;
    if (one != null) return Math.min(one, cap);
    const sib = known(from.flatMap(f => f.enfants)), par = known(from.flatMap(parentsOf)), mate = known(mine.flatMap(parentsOf));
    if (sib.length) return Math.min(mean(sib), cap);
    if (par.length) return Math.min(mean(par) + 29, cap);
    if (mate.length) return Math.min(mean(mate), cap);
    if (dates.get(id)!.length) return Math.min(...dates.get(id)!) - 30;
    const d = m.byId.get(id)!.death;
    return year(d?.date_gedcom) ? when(d!.date_gedcom) - 60 : null;
  };
  for (;;) {
    const found = m.people.flatMap(p => { const g = born.has(p.id) ? null : guess(p.id, p.sex === 'F'); return g == null ? [] : [[p.id, g] as const]; });
    if (!found.length) break;
    for (const [id, g] of found) born.set(id, g);
  }
  const out = new Map<number, Life>();
  for (const p of m.people) {
    const from = born.get(p.id);
    if (from == null) continue;
    const g = p.death?.date_gedcom, died = year(g) ? when(g!) : null, toSure = died != null && !isApprox(g);
    const living = !p.death && from > now - (year(p.birth?.date_gedcom) ? 90 : 75);
    const last = Math.max(from, ...dates.get(p.id)!, ...known((own.get(p.id) ?? []).flatMap(f => f.enfants)));
    const to = toSure ? Math.max(died!, from + 0.2) : living ? now : died != null ? Math.max(died, last) : Math.min(now, Math.max(last + 4, from + 20));
    out.set(p.id, { id: p.id, from, to, fromSure: sure.has(p.id), toSure, living });
  }
  return out;
}

/** Tronçon droit d'un fil, à la hauteur `y` (1 = l'écart entre deux fils voisins). Un virage relie deux tronçons. */
export interface Leg { from: number; to: number; y: number }
export interface Thread extends Life { legs: Leg[]; /** Filiation à confirmer. */ guess: boolean }
export interface Union { t: number; y: number; ids: [number, number]; sure: boolean; end: number | null }
export interface River { threads: Thread[]; unions: Union[]; start: number; end: number; top: number; bottom: number; missing: number[] }

/** Un foyer : le courant où coulent ensemble les parents et leurs enfants. */
interface House { key: string; fam: Family | null; parents: number[]; kids: number[]; start: number; split: number | null; y: number; slot: Map<number, number>; out: Map<number, number> }
interface Node { h: House; dir: -1 | 0 | 1; sides: Map<number, -1 | 1>; kids: { side: -1 | 1; node: Node }[] }
interface Stay { h: House; from: number; to: number; apart: boolean }
interface Strip { from: number; to: number; y: number; h: House }

const ROOM = 1.9; // écart entre deux foyers
const PAUSE = 3; // années libres entre deux vies à la même hauteur

/** Dispose les vies sur les années : on naît dans le courant de ses parents, on le quitte pour former le sien. */
export function riverOf(m: RiverModel, ids: Iterable<number>, root: number, now: number): River {
  const all = spansOf(m, now), wanted = [...new Set(ids)], life = new Map(wanted.flatMap(i => (all.has(i) ? [[i, all.get(i)!] as const] : [])));
  const seq = new Map<number, House[]>([...life.keys()].map(i => [i, []]));
  const house = (key: string, fam: Family | null, parents: number[], kids: number[], start: number, split: number | null = null): House =>
    ({ key, fam, parents, kids, start, split, y: 0, slot: new Map(), out: new Map() });

  // ---- Foyers ----
  const homes: House[] = [];
  const born = new Set<number>();
  for (const f of m.families) {
    const parents = parentsOf(f).filter(i => life.has(i)), kids = f.adoption ? [] : f.enfants.filter(i => life.has(i) && !born.has(i));
    if (parents.length + kids.length < 2) continue;
    const first = Math.min(...kids.map(k => life.get(k)!.from)), wed = year(f.mariage?.date_gedcom) ? when(f.mariage!.date_gedcom) : Infinity;
    let start = Math.min(wed, first - 1);
    if (!Number.isFinite(start)) start = Math.max(...parents.map(p => life.get(p)!.from)) + 25;
    start = Math.min(start, ...parents.map(p => life.get(p)!.to - 0.5));
    start = Math.max(start, ...parents.map(p => life.get(p)!.from + 0.5));
    let split: number | null = null;
    if (f.divorce && parents.length === 2) {
      const e = m.events(parents[0]).find(e => e.kind === 'divorce' && year(e.date) && e.ids.includes(parents[1]));
      split = e ? when(e.date) : Math.max(start, ...kids.map(k => life.get(k)!.from)) + 10;
      if (split <= start + 1 || split >= now) split = null;
    }
    kids.forEach(k => born.add(k));
    homes.push(house('f' + f.id, f, parents, kids.sort((a, b) => life.get(a)!.from - life.get(b)!.from), start, split));
  }
  for (const [i, l] of life) if (!born.has(i)) homes.push(house('p' + i, null, [], [i], l.from));
  for (const h of homes) for (const k of h.kids) seq.get(k)!.unshift(h);
  for (const h of [...homes].sort((a, b) => a.start - b.start)) for (const p of h.parents) seq.get(p)!.push(h);

  const stays = new Map<number, Stay[]>();
  for (const [i, l] of life) {
    const list = seq.get(i)!, out: Stay[] = [];
    list.forEach((h, n) => {
      const from = n ? Math.max(h.start, out.at(-1)!.from + 0.3) : l.from, next = list[n + 1];
      const to = Math.max(from + 0.1, next ? Math.min(l.to, Math.max(next.start, from + 0.3)) : l.to);
      if (h.split && h.parents.includes(i) && h.split > from && h.split < to) out.push({ h, from, to: h.split, apart: false }, { h, from: h.split, to, apart: true });
      else out.push({ h, from, to, apart: false });
    });
    stays.set(i, out);
  }

  // ---- Voisinage : chaque foyer se range au-dessus ou au-dessous de celui par lequel on y arrive ----
  const seen = new Set<House>();
  const grow = (top: House): Node => {
    const tree: Node = { h: top, dir: 0, sides: new Map(), kids: [] }, queue = [tree];
    seen.add(top);
    for (const n of queue) {
      let turn: -1 | 1 = -1;
      for (const p of [...n.h.kids, ...n.h.parents]) {
        const list = seq.get(p)!, at = list.indexOf(n.h);
        for (const h of [list[at - 1], list[at + 1]]) {
          if (!h || seen.has(h)) continue;
          seen.add(h);
          const parent = n.h.parents.indexOf(p);
          const side: -1 | 1 = parent === 0 ? -1 : parent === 1 ? 1 : n.dir || (turn = turn === 1 ? -1 : 1);
          n.sides.set(p, side);
          const node: Node = { h, dir: side, sides: new Map([[p, side === 1 ? -1 : 1]]), kids: [] };
          // Celui par qui l'on arrive tient le bord du côté d'où il vient.
          if (h.parents.length === 2 && h.parents.includes(p) && (h.parents[0] === p) !== (side === 1)) h.parents.reverse();
          n.kids.push({ side, node });
          queue.push(node);
        }
      }
    }
    return tree;
  };

  const slots = (n: Node) => {
    const { h } = n, up: number[] = [], down: number[] = [];
    const leave = (k: number) => stays.get(k)!.filter(s => s.h === h).at(-1)!.to;
    const free = h.kids.filter(k => { const s = n.sides.get(k); if (s) (s < 0 ? up : down).push(k); return !s; });
    for (const k of free) (up.length <= down.length ? up : down).push(k);
    up.sort((a, b) => leave(a) - leave(b)); // les premiers partis tiennent le bord
    down.sort((a, b) => leave(b) - leave(a));
    const row = [...(h.split ? [-1] : []), ...up, ...h.parents, ...down, ...(h.split ? [-2] : [])];
    const y = (i: number) => i - (row.length - 1) / 2;
    row.forEach((p, i) => { if (p > 0) h.slot.set(p, y(i)); });
    if (h.split) { h.out.set(h.parents[0], y(0)); h.out.set(h.parents[1], y(row.length - 1)); }
    return [...h.parents, ...h.kids].flatMap(p => stays.get(p)!.filter(s => s.h === h).map(s => ({ from: s.from, to: s.to, y: (s.apart ? h.out : h.slot).get(p)!, h })));
  };

  /** Range les voisins d'un foyer au plus près, sans croiser une vie de la même époque. */
  const beside = (placed: Strip[], block: Strip[], side: -1 | 1) => {
    let shift = side * ROOM;
    for (const a of placed) for (const b of block) {
      if (a.from - PAUSE >= b.to || b.from - PAUSE >= a.to) continue;
      const need = a.y + side * ROOM - b.y;
      if (side * need > side * shift) shift = need;
    }
    return shift;
  };
  const pack = (n: Node): { strips: Strip[]; houses: House[] } => {
    const strips = slots(n), houses = [n.h];
    // Les foyers récents d'abord : ils restent près du leur, les ancêtres se glissent dans les années d'avant.
    for (const { side, node } of [...n.kids].sort((a, b) => b.node.h.start - a.node.h.start)) {
      const b = pack(node), shift = beside(strips, b.strips, side);
      for (const h of b.houses) h.y += shift;
      strips.push(...b.strips.map(s => ({ ...s, y: s.y + shift })));
      houses.push(...b.houses);
    }
    return { strips, houses };
  };
  const placed: Strip[] = [];
  const first = seq.get(root)?.at(-1);
  for (const h of [...(first ? [first] : []), ...[...homes].sort((a, b) => b.parents.length + b.kids.length - a.parents.length - a.kids.length)]) {
    if (seen.has(h)) continue;
    const b = pack(grow(h)), shift = placed.length ? beside(placed, b.strips, 1) : 0;
    for (const x of b.houses) x.y += shift;
    placed.push(...b.strips.map(s => ({ ...s, y: s.y + shift })));
  }

  settle(placed, [...stays.values()]);

  // ---- Fils ----
  const mid = (h: House) => h.y + mean(h.parents.map(p => h.slot.get(p)!));
  const threads = [...life.values()].map((l): Thread => {
    const list = stays.get(l.id)!, legs: Leg[] = list.map(s => ({ from: s.from, to: s.to, y: s.h.y + (s.apart ? s.h.out : s.h.slot).get(l.id)! }));
    legs.forEach((b, i) => {
      const a = legs[i - 1];
      if (!a) return;
      const turn = Math.min((a.to - a.from) * 0.9, Math.max(1.5, Math.min(12, Math.abs(a.y - b.y) * 0.8)));
      // On se rejoint avant le mariage, on s'éloigne après un divorce.
      if (list[i].apart) b.from = Math.min(b.to, b.from + Math.min(3, (b.to - b.from) * 0.9)); else a.to -= turn;
    });
    const home = list[0].h;
    if (home.kids.includes(l.id) && home.parents.length) {
      const g = legs[0], spring = { from: l.from, to: l.from, y: mid(home) };
      g.from = Math.min(g.to, l.from + 2.5);
      legs.unshift(spring);
    }
    return { ...l, legs, guess: !!home.fam?.hypothetical.includes(l.id) };
  });
  const unions = homes.filter(h => h.parents.length === 2).map((h): Union => {
    const g = h.fam!.mariage?.date_gedcom, dated = !!year(g);
    return { t: dated ? Math.max(h.start, when(g!)) : h.start, y: mid(h), ids: [h.parents[0], h.parents[1]], sure: dated && !isApprox(g), end: h.split };
  });
  const ys = threads.flatMap(t => t.legs.map(l => l.y));
  return {
    threads, unions, start: Math.min(...threads.map(t => t.from)), end: Math.max(...threads.map(t => t.to)),
    top: Math.min(...ys), bottom: Math.max(...ys), missing: wanted.filter(i => !life.has(i)),
  };
}

/** Rapproche les foyers que relie une même vie, sans changer l'ordre de ceux qui se côtoient. */
function settle(strips: Strip[], stays: Stay[][]) {
  const above = new Map<House, Map<House, number>>(), below = new Map<House, Map<House, number>>();
  const keep = (m: typeof above, a: House, b: House, d: number) => { const l = m.get(a) ?? m.set(a, new Map()).get(a)!; l.set(b, Math.max(l.get(b) ?? -Infinity, d)); };
  strips.forEach((a, i) => {
    for (let j = 0; j < i; j++) {
      const b = strips[j];
      if (a.h === b.h || a.from - PAUSE >= b.to || b.from - PAUSE >= a.to) continue;
      const [u, v] = a.y < b.y ? [a, b] : [b, a], d = (u.y - u.h.y) - (v.y - v.h.y) + ROOM;
      keep(above, v.h, u.h, d);
      keep(below, u.h, v.h, d);
    }
  });
  const links = new Map<House, { h: House; d: number }[]>();
  for (const l of stays) l.forEach((b, i) => {
    const a = l[i - 1];
    if (!a || a.h === b.h) return;
    const id = [...b.h.parents].find(p => a.h.slot.has(p) && b.h.slot.has(p))!, d = b.h.slot.get(id)! - a.h.slot.get(id)!;
    links.set(a.h, [...(links.get(a.h) ?? []), { h: b.h, d }]);
    links.set(b.h, [...(links.get(b.h) ?? []), { h: a.h, d: -d }]);
  });
  const order = [...links.keys()].sort((a, b) => a.y - b.y);
  for (let n = 0; n < 80; n++) for (const h of n % 2 ? [...order].reverse() : order) {
    const l = links.get(h)!, goal = mean(l.map(o => o.h.y + o.d));
    let lo = -Infinity, hi = Infinity;
    for (const [o, d] of above.get(h) ?? []) lo = Math.max(lo, o.y + d);
    for (const [o, d] of below.get(h) ?? []) hi = Math.min(hi, o.y - d);
    if (lo <= hi) h.y = Math.max(lo, Math.min(hi, goal));
  }
}

/** Hauteur d'un fil à une date, ou `null` hors de la vie. */
export function yAt(t: Thread, at: number): number | null {
  if (at < t.from || at > t.to) return null;
  for (const [i, l] of t.legs.entries()) {
    if (at < l.from) {
      const a = t.legs[i - 1];
      if (!a) return l.y;
      const u = (at - a.to) / (l.from - a.to || 1);
      return a.y + (l.y - a.y) * u * u * (3 - 2 * u);
    }
    if (at <= l.to) return l.y;
  }
  return t.legs.at(-1)!.y;
}

/** Les plus anciens ascendants (grands-parents et au-delà) encore en vie à la naissance d'une personne, d'après des dates sûres. */
export function elders(m: RiverModel, lives: Map<number, Life>, id: number): { up: number; ids: number[]; years: number } | null {
  const me = lives.get(id);
  if (!me?.fromSure) return null;
  let row = [id], best: ReturnType<typeof elders> = null;
  const seen = new Set(row);
  for (let up = 1; row.length; up++) {
    row = m.families.filter(f => !f.adoption && f.enfants.some(k => row.includes(k) && !f.hypothetical.includes(k))).flatMap(parentsOf).filter(p => !seen.has(p) && !!seen.add(p));
    const met = row.filter(p => { const l = lives.get(p); return up > 1 && l && (l.toSure || l.living) && l.to > me.from; });
    if (met.length) best = { up, ids: met, years: Math.floor(Math.max(...met.map(p => Math.min(lives.get(p)!.to, me.to) - me.from))) };
  }
  return best;
}
