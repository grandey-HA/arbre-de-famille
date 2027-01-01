import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { check, readTree } from './donnees.mjs';
import { toGedcom } from './gedcom.mjs';

const tree = () => readTree('exemple');
const broken = (edit: (d: ReturnType<typeof tree>) => void) => { const d = tree(); edit(d); return check(d).join('\n'); };

describe('vérification avant import', () => {
  it('accepte la famille d’exemple', () => expect(check(tree())).toEqual([]));
  it('refuse un texte sans source', () => {
    expect(broken(d => { d.personnes[9].vie[0].sources = []; })).toContain('récit sans source');
    expect(broken(d => { d.personnes[9].notice_sources = []; })).toContain('notice sans source');
  });
  it('signale numéros en double, liens cassés et dates illisibles', () => {
    expect(broken(d => { d.personnes[1].id = 1; })).toContain('numéro 1 utilisé deux fois');
    expect(broken(d => { d.familles[0].enfants.push(999); })).toContain('personne 999 inconnue');
    expect(broken(d => { d.personnes[0].naissance.date_gedcom = '12 avril 1985'; })).toContain('date illisible « 12 avril 1985 »');
    expect(broken(d => { d.personnes[0].naissance.source = 99; })).toContain('source 99 inconnue');
    expect(broken(d => { d.personnes.shift(); })).toContain('personne n° 1');
  });
  it('n’efface rien quand il reste une erreur', () => {
    const dir = mkdtempSync(join(tmpdir(), 'arbre-'));
    writeFileSync(join(dir, 'arbre.json'), JSON.stringify({ nom: 'X', personnes: [] }));
    expect(() => execFileSync('node', ['scripts/import.mjs'], { env: { ...process.env, ARBRE_DONNEES: dir }, stdio: 'pipe' })).toThrow(/rien n’a été changé/);
  });
});

describe('export GEDCOM', () => {
  const ged = toGedcom(tree()), block = (id: string) => ged.split(/\n(?=0 )/).find(b => b.startsWith(`0 @${id}@`))!;
  it('écrit chaque personne, famille et source une fois, entre HEAD et TRLR', () => {
    expect(ged).toMatch(/^0 HEAD\n[\s\S]*\n0 TRLR\n$/);
    for (const [tag, n] of [['INDI', 36], ['FAM', 16], ['SOUR', 13]] as const) expect(ged.match(new RegExp(`^0 @\\w+@ ${tag}$`, 'gm'))).toHaveLength(n);
  });
  it('met le mari en HUSB quel que soit l’ordre de saisie, et marque l’adoption', () => {
    expect(block('F5')).toContain('1 HUSB @I13@\n1 WIFE @I12@');
    expect(block('I17')).toContain('2 PEDI adopted');
  });
  it('garde des lignes courtes et des textes entiers', () => {
    expect(Math.max(...ged.split('\n').map(l => [...l].length))).toBeLessThanOrEqual(140);
    const note = tree().personnes[9].notice;
    expect(block('I10').replace(/\n2 CONC /g, '')).toContain(note);
  });
});
