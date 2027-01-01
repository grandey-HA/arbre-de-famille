// Fond de carte sommaire (src/data/fond.json) : contours Natural Earth au 1:50 000 000,
// domaine public, via le paquet world-atlas. À relancer seulement si la projection change :
//   node --experimental-strip-types scripts/build-map.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { project } from '../src/lib/geo.ts';

const topo = JSON.parse(readFileSync(new URL('../node_modules/world-atlas/countries-50m.json', import.meta.url), 'utf8'));
const { scale: [sx, sy], translate: [tx, ty] } = topo.transform;
const arcs = topo.arcs.map(a => { let x = 0, y = 0; return a.map(([dx, dy]) => [(x += dx) * sx + tx, (y += dy) * sy + ty]); });
const ring = ids => ids.flatMap((i, n) => { const a = i < 0 ? [...arcs[~i]].reverse() : arcs[i]; return n ? a.slice(1) : a; });

const FRANCE = 'France';
const NEIGHBOURS = ['Belgium', 'Luxembourg', 'Netherlands', 'Germany', 'Switzerland', 'Italy', 'Spain', 'Portugal', 'United Kingdom',
  'Ireland', 'Austria', 'Andorra', 'Monaco', 'Liechtenstein', 'Denmark', 'Czechia', 'Slovenia', 'Croatia', 'Poland', 'San Marino', 'Vatican'];

function path(name) {
  const g = topo.objects.countries.geometries.find(g => g.properties.name === name);
  if (!g) throw new Error('Pays absent : ' + name);
  const polys = g.type === 'Polygon' ? [g.arcs] : g.arcs;
  return polys.flat().map(ring)
    .filter(r => r.every(([x, y]) => x > -12 && x < 25 && y > 35 && y < 61)) // écarte l'outre-mer
    .map(r => 'M' + r.slice(0, -1).map(([x, y]) => project(x, y).map(v => v.toFixed(1)).join(' ')).join('L') + 'Z').join('');
}
const out = { france: path(FRANCE), voisins: NEIGHBOURS.map(path) };
writeFileSync(new URL('../src/data/fond.json', import.meta.url), JSON.stringify(out) + '\n');
console.log('fond.json', Math.round(JSON.stringify(out).length / 1024) + ' ko');
