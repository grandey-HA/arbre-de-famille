// Mise en page automatique de l'arbre : une place [x, rang] par personne, sans rien régler à la main.
//
// 1. Les couples forment des blocs, un rang par génération (les enfants sous leurs parents).
// 2. Un parcours depuis la personne n° 1 donne un premier ordre : côté du père à gauche, côté de la mère à droite.
// 3. Des passages successifs échangent les blocs voisins tant que cela retire des croisements.
// 4. Chaque rang est étalé au plus près de ses parents et de ses enfants, sans chevauchement.
import { ROOT, parentsIn } from './tree';
import type { RawFamily } from './model';

export interface Spot { x: number; row: number }
type Fam = Pick<RawFamily, 'parent1' | 'parent2' | 'enfants' | 'adoption'>;

/** Écart entre deux cartes d'un même foyer ou d'une même fratrie, et entre deux familles voisines. */
const GAP = 200, FAMILY_GAP = 230;

interface Block { members: number[]; row: number; x: number }

export function layout(families: Fam[], root = ROOT): Map<number, Spot> {
  const sorted = [...families].sort((a, b) => +!!a.adoption - +!!b.adoption); // la naissance passe avant l'adoption
  const asParent = new Map<number, Fam[]>(), asChild = new Map<number, Fam[]>();
  const push = (m: Map<number, Fam[]>, k: number, f: Fam) => { const l = m.get(k); if (l) l.push(f); else m.set(k, [f]); };
  for (const f of sorted) { for (const p of parentsIn(f)) push(asParent, p, f); for (const k of f.enfants) push(asChild, k, f); }

  // ---- Blocs : une personne et ses conjoints, de proche en proche ----
  const blockOf = new Map<number, Block>(), blocks: Block[] = [];
  const blockFor = (id: number): Block => {
    const known = blockOf.get(id);
    if (known) return known;
    const b: Block = { members: [id], row: 0, x: 0 };
    blockOf.set(id, b);
    for (let i = 0; i < b.members.length; i++) {
      const at = b.members[i];
      for (const f of asParent.get(at) ?? []) for (const p of parentsIn(f)) if (!blockOf.has(p)) {
        blockOf.set(p, b);
        // Le premier conjoint à droite, le suivant à gauche : chacun touche la personne qu'il a épousée.
        const where = b.members.indexOf(at);
        if (where === 0 && b.members.length > 1) { b.members.unshift(p); i++; } else b.members.splice(where + 1, 0, p);
      }
    }
    blocks.push(b);
    return b;
  };

  // ---- Rangs : de proche en proche depuis la racine, puis chaque enfant repoussé sous ses deux parents ----
  const first = blockFor(root), queue = [first], seen = new Set(queue);
  const reach = (id: number, row: number) => { const b = blockFor(id); if (!seen.has(b)) { b.row = row; seen.add(b); queue.push(b); } };
  for (const b of queue) for (const id of b.members) {
    for (const f of asChild.get(id) ?? []) { for (const p of parentsIn(f)) reach(p, b.row - 1); for (const k of f.enfants) reach(k, b.row); }
    for (const f of asParent.get(id) ?? []) for (const k of f.enfants) reach(k, b.row + 1);
  }
  const placed = (f: Fam) => [...parentsIn(f), ...f.enfants].some(i => blockOf.has(i));
  const near = sorted.filter(placed);
  for (let turn = 0, moved = true; moved && turn < blocks.length; turn++) { // la limite protège d'une boucle dans les données
    moved = false;
    for (const f of near) for (const p of parentsIn(f)) for (const k of f.enfants) {
      const a = blockFor(p), b = blockFor(k);
      if (a !== b && b.row <= a.row) { b.row = a.row + 1; moved = true; }
    }
  }
  const low = Math.max(...blocks.map(b => b.row));
  for (const b of blocks) b.row -= low;

  // ---- Premier ordre : les ascendants à gauche, la personne, ses enfants, puis le côté du conjoint ----
  const rows = new Map<number, Block[]>(), done = new Set<Block>();
  const walk = (b: Block) => {
    if (done.has(b)) return;
    done.add(b);
    const up = (id: number) => { for (const f of asChild.get(id) ?? []) { parentsIn(f).forEach(p => walk(blockFor(p))); f.enfants.forEach(k => walk(blockFor(k))); } };
    const left = b.members.slice(0, Math.ceil(b.members.length / 2)), right = b.members.slice(left.length);
    left.forEach(up);
    rows.set(b.row, [...(rows.get(b.row) ?? []), b]);
    for (const id of b.members) for (const f of asParent.get(id) ?? []) f.enfants.forEach(k => walk(blockFor(k)));
    right.forEach(up);
  };
  walk(first);
  const levels = [...rows.keys()].sort((a, b) => a - b).map(r => rows.get(r)!);

  // ---- Croisements : chaque trait va du milieu d'un couple à un enfant ----
  interface Edge { parents: number[]; kid: number }
  const edges: Edge[] = near.flatMap(f => { const parents = parentsIn(f); return parents.length ? f.enfants.map(kid => ({ parents, kid })) : []; });
  const ups = new Map<Block, Edge[]>(), downs = new Map<Block, Edge[]>();
  for (const e of edges) {
    for (const [m, b] of [[ups, blockFor(e.kid)], [downs, blockFor(e.parents[0])]] as const) { const l = m.get(b); if (l) l.push(e); else m.set(b, [e]); }
  }
  const at = new Map<number, number>(), rowOf = new Map(levels.flatMap(line => line.map((b): [Block, Block[]] => [b, line])));
  const number = (line: Block[]) => { let n = 0; for (const b of line) { for (const id of b.members) at.set(id, n++); n += 0.5; } };
  levels.forEach(number);
  const mean = (l: number[]) => l.reduce((s, v) => s + v, 0) / l.length;
  const top = (e: Edge) => mean(e.parents.map(p => at.get(p)!)), bottom = (e: Edge) => at.get(e.kid)!;
  const cross = (l: Edge[], r: Edge[], far: (e: Edge) => number) => { let n = 0; for (const a of l) for (const b of r) if (far(a) > far(b)) n++; return n; };
  const between = (a: Block, b: Block) => cross(ups.get(a) ?? [], ups.get(b) ?? [], top) + cross(downs.get(a) ?? [], downs.get(b) ?? [], bottom);
  const total = (lines = levels) => lines.reduce((sum, line) => {
    const all = line.flatMap(b => ups.get(b) ?? []).map(e => [top(e), bottom(e)]);
    let n = 0;
    for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) if ((all[i][0] - all[j][0]) * (all[i][1] - all[j][1]) < 0) n++;
    return sum + n;
  }, 0);

  const swap = () => {
    for (let pass = 0, moved = true; moved && pass < 30; pass++) {
      moved = false;
      for (const line of levels) {
        for (let i = 0; i + 1 < line.length; i++) if (between(line[i + 1], line[i]) < between(line[i], line[i + 1])) {
          [line[i], line[i + 1]] = [line[i + 1], line[i]];
          moved = true;
          number(line);
        }
      }
    }
  };
  /** Dans un couple, celui dont les parents sont les plus à gauche se met à gauche. */
  const turn = () => {
    for (const line of levels) for (const b of line) {
      if (b.members.length < 2) continue;
      const from = (id: number) => { const e = (ups.get(b) ?? []).find(x => x.kid === id); return e ? top(e) : null; };
      const a = from(b.members[0]), z = from(b.members.at(-1)!);
      if (a !== null && z !== null && a > z) { b.members.reverse(); number(line); }
    }
  };
  const settle = (line: Block[], pull: (b: Block) => number[]) => {
    const goal = new Map(line.map((b): [Block, number] => { const l = pull(b); return [b, l.length ? mean(l) : mean(b.members.map(i => at.get(i)!))]; }));
    line.sort((a, b) => goal.get(a)! - goal.get(b)!);
    number(line);
  };
  /** Rend à chaque fratrie l'ordre des données (celui des naissances), si cela n'ajoute pas de croisement. */
  const tidy = () => {
    for (const f of near) {
      const mine = [...new Set(f.enfants.map(blockFor))], line = rowOf.get(mine[0]);
      if (mine.length < 2 || !line || mine.some(b => b.row !== mine[0].row)) continue;
      const slots = mine.map(b => line.indexOf(b)).sort((a, b) => a - b);
      if (slots.every((s, i) => line[s] === mine[i])) continue;
      // Seuls comptent les traits qui arrivent à ce rang, et ceux qui en partent.
      const touched = [...new Set([line, ...line.flatMap(b => downs.get(b) ?? []).map(e => rowOf.get(blockFor(e.kid))!)])];
      const before = [...line], n = total(touched);
      slots.forEach((s, i) => { line[s] = mine[i]; });
      number(line);
      if (total(touched) > n) { line.splice(0, line.length, ...before); number(line); }
    }
  };
  let best = { n: Infinity, levels: [] as Block[][], members: new Map<Block, number[]>() };
  const keep = () => { const n = total(); if (n < best.n) best = { n, levels: levels.map(l => [...l]), members: new Map(blocks.map(b => [b, [...b.members]])) }; };
  tidy(); turn(); swap(); keep();
  for (let pass = 0; pass < 8 && best.n > 0; pass++) {
    for (const line of levels) settle(line, b => (ups.get(b) ?? []).map(top));
    turn(); swap(); keep();
    for (const line of [...levels].reverse()) settle(line, b => (downs.get(b) ?? []).map(bottom));
    turn(); swap(); keep();
  }
  levels.forEach((line, i) => line.splice(0, line.length, ...best.levels[i]));
  for (const [b, members] of best.members) b.members = members;
  levels.forEach(number);
  tidy();

  // ---- Abscisses ----
  const offset = (b: Block, id: number) => b.members.indexOf(id) * GAP;
  const xOf = (id: number) => { const b = blockFor(id); return b.x + offset(b, id); };
  const kin = (a: Block, b: Block) => a.members.some(i => b.members.some(j => (asChild.get(i) ?? []).some(f => f.enfants.includes(j))));
  const space = levels.map(line => line.map((b, i) => (i ? (line[i - 1].members.length - 1) * GAP + (kin(line[i - 1], b) ? GAP : FAMILY_GAP) : 0)));
  levels.forEach((line, l) => { let x = 0; line.forEach((b, i) => { x += space[l][i]; b.x = x; }); });
  const byFamily = (b: Block, list: Map<Block, Edge[]>) => {
    const groups = new Map<string, Edge[]>();
    for (const e of list.get(b) ?? []) { const k = e.parents.join('-'); groups.set(k, [...(groups.get(k) ?? []), e]); }
    return [...groups.values()];
  };
  const fromParents = new Map(blocks.map(b => [b, byFamily(b, ups)])), fromKids = new Map(blocks.map(b => [b, byFamily(b, downs)]));
  const wanted = (b: Block, up: boolean, down: boolean): [number, number] | null => {
    const pulls: number[] = [];
    if (up) for (const g of fromParents.get(b)!) for (const e of g) pulls.push(mean(e.parents.map(xOf)) - offset(b, e.kid));
    if (down) for (const g of fromKids.get(b)!) { const xs = g.map(e => xOf(e.kid)); pulls.push((Math.min(...xs) + Math.max(...xs)) / 2 - mean(g[0].parents.map(p => offset(b, p)))); }
    return pulls.length ? [mean(pulls), pulls.length] : null;
  };
  /** Au plus près des places voulues, dans l'ordre et sans chevauchement (régression isotone). */
  const spread = (l: number, up: boolean, down: boolean) => {
    const line = levels[l], runs: { sum: number; weight: number; from: number }[] = [], base: number[] = [];
    line.forEach((b, i) => {
      base[i] = (base[i - 1] ?? 0) + space[l][i];
      const [goal, weight] = wanted(b, up, down) ?? [b.x, 0.05];
      runs.push({ sum: (goal - base[i]) * weight, weight, from: i });
      for (let a = runs.at(-2), z = runs.at(-1)!; a && a.sum / a.weight > z.sum / z.weight; a = runs.at(-2), z = runs.at(-1)!) {
        a.sum += z.sum; a.weight += z.weight; runs.pop();
      }
    });
    runs.forEach((r, k) => { for (let i = r.from; i < (runs[k + 1]?.from ?? line.length); i++) line[i].x = r.sum / r.weight + base[i]; });
  };
  for (let pass = 0; pass < 24; pass++) {
    const last = pass > 15;
    for (let l = 0; l < levels.length; l++) spread(l, true, last);
    for (let l = levels.length - 1; l >= 0; l--) spread(l, last, true);
  }
  // Pour finir, qui n'a pas d'enfant se met droit sous ses parents.
  for (let l = 0; l < levels.length; l++) spread(l, true, true);

  const zero = xOf(root), out = new Map<number, Spot>();
  for (const line of levels) for (const b of line) for (const id of b.members) out.set(id, { x: Math.round(xOf(id) - zero), row: b.row });
  return out;
}
