import type { Model } from './model';

/** Ce que le ciel lit du modèle. */
export type SkyModel = Pick<Model, 'people' | 'families' | 'relations'>;
export type SkyLink = { a: number; b: number; kind: 'parent' | 'enfant' | 'probable' | 'adoption' | 'acte' };
/** Les étoiles d'abord (`ids`), puis un nœud par famille (`hubs`) ; `a` et `b` d'un fil sont des rangs dans cette liste. */
export interface Sky {
  ids: number[]; hubs: number[]; links: SkyLink[]; index: Map<number, number>;
  /** Nombre de proches directs, qui donne la taille de l'étoile. */
  degree: number[];
  /** Nombre de fils de chaque point : plus il en a, moins chacun le tire. */
  count: Float64Array;
  x: Float64Array; y: Float64Array; vx: Float64Array; vy: Float64Array;
}

const LENGTH: Record<SkyLink['kind'], number> = { parent: 30, enfant: 52, probable: 52, adoption: 80, acte: 60 };

/** Ciel de départ : les familles s'ouvrent en éventail autour de `root`, sans se croiser. */
export function skyOf(m: SkyModel, root: number): Sky {
  const ids = m.people.map(p => p.id), index = new Map(ids.map((id, i) => [id, i]));
  const hubs: number[] = [], links: SkyLink[] = [];
  const linked = new Set<number>();
  for (const f of m.families) {
    const parents = [f.parent1, f.parent2].filter((i): i is number => !!i && index.has(i)), kids = f.enfants.filter(i => index.has(i));
    if (parents.length + kids.length < 2) continue;
    const h = ids.length + hubs.push(f.id) - 1;
    for (const p of parents) links.push({ a: index.get(p)!, b: h, kind: f.adoption ? 'adoption' : 'parent' });
    for (const k of kids) links.push({ a: index.get(k)!, b: h, kind: f.adoption ? 'adoption' : f.hypothetical.includes(k) ? 'probable' : 'enfant' });
    for (const i of [...parents, ...kids]) linked.add(i);
  }
  // Témoins, parrains, homonymes : un fil d'acte évite qu'ils restent perdus dans le ciel.
  for (const id of ids) if (!linked.has(id)) for (const r of m.relations(id)) {
    if (r.kind !== 'link' || !index.has(r.id) || (r.id < id && !linked.has(r.id))) continue;
    links.push({ a: index.get(id)!, b: index.get(r.id)!, kind: 'acte' });
  }

  const n = ids.length + hubs.length, degree = ids.map(() => 0);
  const near: number[][] = Array.from({ length: n }, () => []);
  for (const l of links) { near[l.a].push(l.b); near[l.b].push(l.a); }
  for (let i = 0; i < ids.length; i++) degree[i] = new Set(near[i].flatMap(h => (h < ids.length ? [h] : near[h]))).size - (near[i].some(h => h >= ids.length) ? 1 : 0);

  const s: Sky = { ids, hubs, links, index, degree, count: Float64Array.from(near, l => l.length), x: new Float64Array(n), y: new Float64Array(n), vx: new Float64Array(n), vy: new Float64Array(n) };
  // Arbre de parcours depuis la racine : chaque branche reçoit un angle selon son nombre de feuilles.
  const seen = new Uint8Array(n), kids: number[][] = Array.from({ length: n }, () => []);
  const start = index.get(root) ?? 0, order = [start];
  seen[start] = 1;
  for (const i of order) for (const j of near[i]) if (!seen[j]) { seen[j] = 1; kids[i].push(j); order.push(j); }
  const leaves = new Float64Array(n);
  for (const i of [...order].reverse()) leaves[i] = kids[i].reduce((t, j) => t + leaves[j], 0) || 1;
  const place = (i: number, a0: number, a1: number, r: number) => {
    const a = (a0 + a1) / 2;
    s.x[i] = Math.cos(a) * r; s.y[i] = Math.sin(a) * r;
    let from = a0;
    for (const j of kids[i]) { const w = (a1 - a0) * leaves[j] / leaves[i]; place(j, from, from + w, r + 46); from += w; }
  };
  place(start, -Math.PI, Math.PI, 0);
  const far = Math.max(120, ...order.map(i => Math.hypot(s.x[i], s.y[i])));
  const lost = [...seen.keys()].filter(i => !seen[i]);
  lost.forEach((i, k) => { const a = 2.4 * k + 0.6; s.x[i] = Math.cos(a) * far; s.y[i] = Math.sin(a) * far; });
  return s;
}

/** Un pas du mouvement : les étoiles se repoussent, les fils les retiennent. `held` suit le doigt ; `wide` étire le ciel à la forme de l'écran. */
export function tick(s: Sky, alpha: number, held: { i: number; x: number; y: number } | null = null, wide = 1) {
  const { x, y, vx, vy, links, count } = s, n = x.length, stars = s.ids.length;
  for (const l of links) {
    const dx = x[l.b] + vx[l.b] - x[l.a] - vx[l.a], dy = y[l.b] + vy[l.b] - y[l.a] - vy[l.a], d = Math.hypot(dx, dy) || 1;
    const f = (d - LENGTH[l.kind]) / d * alpha * (l.kind === 'adoption' ? 0.05 : 1 / Math.min(count[l.a], count[l.b]));
    const share = count[l.a] / (count[l.a] + count[l.b]);
    vx[l.b] -= dx * f * share; vy[l.b] -= dy * f * share;
    vx[l.a] += dx * f * (1 - share); vy[l.a] += dy * f * (1 - share);
  }
  for (let i = 0; i < n; i++) for (let j = 0; j < i; j++) {
    const dx = x[i] - x[j] || 0.01 * (i - j), dy = y[i] - y[j] || 0.01, d2 = Math.max(60, dx * dx + dy * dy);
    if (d2 > 640000) continue;
    const f = alpha * (i < stars ? 1 : 0.55) * (j < stars ? 1 : 0.55) * 230 / d2;
    vx[i] += dx * f; vy[i] += dy * f; vx[j] -= dx * f; vy[j] -= dy * f;
  }
  for (let i = 0; i < n; i++) {
    vx[i] = (vx[i] - x[i] * alpha * 0.022 / wide) * 0.6;
    vy[i] = (vy[i] - y[i] * alpha * 0.022 * wide) * 0.6;
    x[i] += vx[i]; y[i] += vy[i];
  }
  if (held) { x[held.i] = held.x; y[held.i] = held.y; vx[held.i] = vy[held.i] = 0; }
}

export const COOL = 0.972;
/** Laisse le ciel se poser d'un coup. */
export function settle(s: Sky, wide = 1) {
  for (let a = 1; a > 0.006; a *= COOL) tick(s, a, null, wide);
  return s;
}

/** Fil le plus court entre deux personnes, étoiles et nœuds compris ; vide si rien ne les relie. L'adoption ne sert qu'à défaut. */
export function pathBetween(s: Sky, a: number, b: number): number[] {
  const from = s.index.get(a), to = s.index.get(b);
  if (from == null || to == null) return [];
  for (const all of [false, true]) {
    const near = new Map<number, number[]>();
    const add = (i: number, j: number) => { const l = near.get(i); if (l) l.push(j); else near.set(i, [j]); };
    for (const l of s.links) if (all || (l.kind !== 'adoption' && l.kind !== 'acte')) { add(l.a, l.b); add(l.b, l.a); }
    const back = new Map<number, number>([[from, -1]]);
    for (const [i] of back) { if (i === to) break; for (const j of near.get(i) ?? []) if (!back.has(j)) back.set(j, i); }
    if (!back.has(to)) continue;
    const out: number[] = [];
    for (let i = to; i !== -1; i = back.get(i)!) out.unshift(i);
    return out;
  }
  return [];
}

export interface Figure { name: string; members: number[] }
/** Constellations : un même nom porté de proche en proche par au moins `min` personnes. */
export function figures(m: Pick<Model, 'people'>, s: Sky, min = 5): Figure[] {
  const top = s.ids.map((_, i) => i);
  const find = (i: number): number => (top[i] === i ? i : (top[i] = find(top[i])));
  const last = m.people.map(p => p.last);
  const heads = new Map<string, number>();
  for (const l of s.links) {
    if (l.b < s.ids.length || l.kind === 'adoption' || !last[l.a]) continue;
    const key = l.b + '|' + last[l.a], first = heads.get(key);
    if (first == null) heads.set(key, l.a); else top[find(l.a)] = find(first);
  }
  const groups = new Map<number, number[]>();
  s.ids.forEach((_, i) => { const t = find(i); groups.set(t, [...(groups.get(t) ?? []), i]); });
  return [...groups.values()].filter(g => g.length >= min).map(g => ({ name: last[g[0]], members: g })).sort((a, b) => b.members.length - a.members.length);
}
