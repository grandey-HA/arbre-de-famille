// Export GEDCOM 5.5.1, le format d'échange que lisent Geneanet, Gramps, Heredis, FamilySearch…
const refs = (tag, prefix, ids) => ids.map(i => `1 ${tag} @${prefix}${i}@`);

function text(level, tag, value) {
  const out = [];
  value.split('\n').forEach((line, l) => {
    const chars = [...line];
    let first = true;
    do {
      let n = Math.min(120, chars.length);
      // Une coupure ne doit pas toucher une espace : beaucoup de lecteurs la suppriment.
      while (n < chars.length && n > 1 && (chars[n] === ' ' || chars[n - 1] === ' ')) n--;
      const part = chars.splice(0, n).join('');
      out.push(!out.length ? `${level} ${tag} ${part}` : `${level + 1} ${first && l ? 'CONT' : 'CONC'} ${part}`);
      first = false;
    } while (chars.length);
  });
  return out;
}

const event = (tag, e) => !e ? [] : [
  `1 ${tag}`,
  ...(e.date_gedcom ? [`2 DATE ${e.date_gedcom}`] : []),
  ...(e.lieu ? [`2 PLAC ${e.lieu}`] : []),
  ...(e.source != null ? [`2 SOUR @S${e.source}@`] : []),
];

export function toGedcom(d) {
  const woman = id => d.personnes.find(p => p.id === id)?.sexe === 'F';
  return [
    '0 HEAD', '1 SOUR ARBRE_DE_FAMILLE', '2 NAME Arbre de famille', '1 GEDC', '2 VERS 5.5.1', '2 FORM LINEAGE-LINKED', '1 CHAR UTF-8', '1 SUBM @U1@',
    '0 @U1@ SUBM', `1 NAME ${d.nom}`,
    ...d.personnes.flatMap(p => [
      `0 @I${p.id}@ INDI`, `1 NAME ${p.nom}`, `1 SEX ${p.sexe}`, ...event('BIRT', p.naissance), ...event('DEAT', p.deces),
      ...d.familles.filter(f => f.enfants.includes(p.id)).flatMap(f => [`1 FAMC @F${f.id}@`, ...(f.adoption ? ['2 PEDI adopted'] : [])]),
      ...refs('FAMS', 'F', d.familles.filter(f => f.parent1 === p.id || f.parent2 === p.id).map(f => f.id)),
      ...[p.notice, ...(p.vie ?? []).map(v => v.texte)].filter(Boolean).flatMap(t => text(1, 'NOTE', t)),
      ...refs('SOUR', 'S', p.sources ?? []),
    ]),
    ...d.familles.flatMap(f => {
      const swap = woman(f.parent1) && f.parent2 != null && !woman(f.parent2), [h, w] = swap ? [f.parent2, f.parent1] : [f.parent1, f.parent2];
      return [
        `0 @F${f.id}@ FAM`, ...(h != null ? [`1 ${woman(h) && w == null ? 'WIFE' : 'HUSB'} @I${h}@`] : []), ...(w != null ? [`1 WIFE @I${w}@`] : []),
        ...refs('CHIL', 'I', f.enfants), ...event('MARR', f.mariage), ...(f.divorce ? ['1 DIV Y'] : []),
        ...(f.notice ? text(1, 'NOTE', f.notice) : []), ...refs('SOUR', 'S', [f.source]),
      ];
    }),
    ...d.sources.flatMap(s => [`0 @S${s.id}@ SOUR`, ...text(1, 'TITL', s.reference)]),
    '0 TRLR',
  ].join('\n') + '\n';
}
