import { describe, expect, it } from 'vitest';
import { EXEMPLE } from './essai';
import { type Family, type Person, type RawData } from './model';
import { blend, fanBounds, fanLayout, labelOf, sectorPath, type FanNode, type Pedigree } from './fan';

const man = (id: number, sex: 'M' | 'F' = 'M') => ({ id, sex }) as Person;
const fam = (id: number, parent1: number | null, parent2: number | null, enfants: number[], adoption = false) =>
  ({ id, parent1, parent2, enfants, adoption, hypothetical: [] as number[] }) as unknown as Family;
const model = (people: Person[], families: Family[]): Pedigree => ({ byId: new Map(people.map(p => [p.id, p])), families });

/** 9001 : père 9002 (dont on connaît les deux parents), mère 9003 (sans parents), père adoptif 9009. */
const small = model(
  [man(9001), man(9002), man(9003, 'F'), man(9004), man(9005, 'F'), man(9009)],
  [fam(1, 9002, 9003, [9001]), fam(2, 9004, 9005, [9002]), fam(3, 9009, 9003, [9001], true)],
);
const opts = { depth: 5, sweep: Math.PI };
const node = (nodes: FanNode[], id: number) => nodes.find(n => n.id === id)!;

describe('éventail', () => {
  const fan = fanLayout(small, 9001, opts);

  it('met la personne au centre, le père à gauche et la mère à droite', () => {
    expect(node(fan.nodes, 9001)).toMatchObject({ gen: 0, r0: 0 });
    const f = node(fan.nodes, 9002), m = node(fan.nodes, 9003);
    expect([f.gen, m.gen]).toEqual([1, 1]);
    expect(f.a0).toBeCloseTo(-Math.PI / 2);
    expect(f.a1).toBeCloseTo(m.a0);
    expect(m.a1).toBeCloseTo(Math.PI / 2);
  });

  it('suit la filiation de naissance, pas l’adoption', () => {
    expect(node(fan.nodes, 9009)).toBeUndefined();
  });

  it('montre une case vide pour chaque parent à retrouver, sans aller plus loin', () => {
    const gaps = fan.nodes.filter(n => n.id === null);
    expect(gaps.map(g => [g.child, g.sex, g.gen])).toEqual([[9004, 'M', 3], [9004, 'F', 3], [9005, 'M', 3], [9005, 'F', 3], [9003, 'M', 2], [9003, 'F', 2]]);
  });

  it('donne plus de place aux branches mieux connues et garde les parents dans la largeur de leur enfant', () => {
    const w = (n: FanNode) => n.a1 - n.a0;
    expect(w(node(fan.nodes, 9002))).toBeGreaterThan(w(node(fan.nodes, 9003)));
    for (const n of fan.nodes.filter(n => n.gen > 1)) {
      const c = node(fan.nodes, n.child!);
      expect(n.a0).toBeGreaterThanOrEqual(c.a0 - 1e-9);
      expect(n.a1).toBeLessThanOrEqual(c.a1 + 1e-9);
      expect(n.r0).toBe(c.r1);
    }
  });

  it('laisse une largeur lisible au parent peu documenté', () => {
    const people = [man(9000), man(9001), man(9002, 'F')], families = [fam(1, 9001, 9002, [9000])];
    for (let i = 2; i < 40; i++) { people.push(man(9001 + i, i % 2 ? 'F' : 'M')); if (i % 2) families.push(fam(i, 9000 + i, 9001 + i, [9000 + (i + 1) / 2])); }
    const lone = fanLayout(model([man(1), man(2), man(9000, 'F'), ...people.slice(1)], [fam(99, 2, 9000, [1]), ...families]), 1, { depth: 9, sweep: 1 });
    expect(node(lone.nodes, 2).a1 - node(lone.nodes, 2).a0).toBeCloseTo(0.18);
  });

  it('resserre les anneaux sur téléphone', () => {
    const tight = fanLayout(small, 9001, { ...opts, compact: true });
    expect(tight.center).toBeLessThan(fan.center);
    expect(tight.radius).toBeLessThan(fan.radius * 0.75);
    expect(node(tight.nodes, 9002).r0).toBe(tight.center);
  });

  it('cadre la forme réelle, disque du centre compris', () => {
    const b = fanBounds([{ a0: -Math.PI, a1: Math.PI, r0: 0, r1: 10 }, { a0: 0, a1: Math.PI / 2, r0: 10, r1: 50 }]);
    expect([b.left, b.top, b.right, b.bottom].map(Math.round)).toEqual([-10, -50, 50, 10]);
    // Un arc qui passe par le sommet monte plus haut que ses deux bords.
    expect(fanBounds([{ a0: -0.5, a1: 0.5, r0: 10, r1: 50 }]).top).toBeCloseTo(-50);
  });

  it('s’arrête à la profondeur demandée et dit combien d’ancêtres restent derrière', () => {
    const near = fanLayout(small, 9001, { ...opts, depth: 1 });
    expect(near.nodes.map(n => n.id)).toEqual([9001, 9002, 9003]);
    expect(node(near.nodes, 9002).more).toBe(2);
    expect(node(near.nodes, 9003).more).toBe(0);
    expect([near.known, near.max]).toEqual([4, 2]);
  });

  it('garde des clés uniques quand un ancêtre revient par deux chemins', () => {
    const twice = model([man(9001), man(9002), man(9003, 'F'), man(9004)], [fam(1, 9002, 9003, [9001]), fam(2, 9004, null, [9002, 9003])]);
    const { nodes, known } = fanLayout(twice, 9001, opts);
    expect(nodes.filter(n => n.id === 9004)).toHaveLength(2);
    expect(new Set(nodes.map(n => n.key)).size).toBe(nodes.length);
    expect(known).toBe(3);
  });

  it('ne tourne pas en rond si les données se mordent la queue', () => {
    const loop = model([man(9001), man(9002)], [fam(1, 9002, null, [9001]), fam(2, 9001, null, [9002])]);
    expect(fanLayout(loop, 9001, opts).nodes.filter(n => n.id).map(n => n.id)).toEqual([9001, 9002]);
  });

  it('écrit en travers quand c’est large, le long du rayon quand c’est étroit, et se tait sinon', () => {
    const at = (w: number) => ({ a0: 0, a1: w / 150, r0: 100, r1: 200 });
    expect(labelOf(at(200), ['Bernadette', 'Tremblaye', '1790 – 1852'])).toEqual({ dir: 'arc', lines: ['Bernadette', 'Tremblaye', '1790 – 1852'] });
    expect(labelOf(at(34), ['Bernadette', 'Tremblaye', '1790 – 1852'])).toEqual({ dir: 'radial', lines: ['Bernadette', 'Tremblaye'] });
    expect(labelOf(at(18), ['Marie-Madeleine-Bernadette', 'Tremblaye', '']).lines[0]).toMatch(/…$/);
    expect(labelOf(at(6), ['Bernadette', '', '']).lines).toEqual([]);
  });

  it('laisse entières les dates d’une case étroite', () => {
    expect(labelOf({ a0: 0, a1: 0.35, r0: 100, r1: 212 }, ['Jean', 'Châtaigneraie', '1833 – av. 1909']).lines[2]).toBe('1833 – av. 1909');
  });

  it('trace un secteur fermé, et passe d’une forme à l’autre', () => {
    const a = { a0: 0, a1: 1, r0: 10, r1: 20 }, b = { a0: 1, a1: 3, r0: 30, r1: 60 };
    expect(sectorPath(a)).toMatch(/^M.*A20 20 0 0 1.*A10 10 0 0 0.*Z$/);
    // Le disque du centre n'a ni rayon ni couture visibles.
    expect(sectorPath({ a0: -Math.PI, a1: Math.PI, r0: 0, r1: 20 })).toBe('M0 -20A20 20 0 1 1 0 20A20 20 0 1 1 0 -20Z');
    expect(blend(a, b, 0)).toEqual(a);
    expect(blend(a, b, 1)).toEqual(b);
    expect(blend(a, b, 0.5)).toEqual({ a0: 0.5, a1: 2, r0: 20, r1: 40 });
  });
});

describe('éventail de la famille d’exemple', () => {
  it('se dessine pour chaque personne, sans chevauchement dans un même anneau', () => {
    for (const p of EXEMPLE.people) {
      const { nodes } = fanLayout(EXEMPLE, p.id, { depth: 20, sweep: 4 });
      for (let g = 1; g <= 12; g++) {
        const ring = nodes.filter(n => n.gen === g).sort((a, b) => a.a0 - b.a0);
        for (let i = 1; i < ring.length; i++) expect(ring[i].a0, `${p.full}, anneau ${g}`).toBeGreaterThanOrEqual(ring[i - 1].a1 - 1e-9);
      }
    }
  });
  it('donne à Jean son père de naissance, pas son père adoptif', () => {
    expect(fanLayout(EXEMPLE, 17, { depth: 1, sweep: 4 }).nodes.map(n => n.id)).toEqual([17, 15, 16]);
  });
});
