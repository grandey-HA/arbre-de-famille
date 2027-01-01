import { useMemo, useState } from 'react';
import { Paperclip, Search } from 'lucide-react';
import type { AppApi } from '../App';
import { norm, type Person } from '../lib/model';
import { year } from '../lib/dates';
import type { Branch } from '../lib/tree';
import { branchShort } from '../lib/kinship';
import { Monogram } from './ui';

const MIN = 1850, MAX = 2030;
const CHIPS: (Branch | 'all')[] = ['all', 'core', 'pat', 'mat', 'conj', 'other'];

export function Directory({ api, padRight }: { api: AppApi; padRight: boolean }) {
  const { model, selected } = api;
  const [q, setQ] = useState('');
  const [branch, setBranch] = useState<Branch | 'all'>('all');
  const [sort, setSort] = useState<'famille' | 'naissance'>('famille');

  const list = useMemo(() => {
    const t = norm(q);
    return model.people.filter(p => (branch === 'all' || p.branch === branch) && (!t || api.searchOf(p.id).includes(t)));
  }, [model, q, branch, api]);

  const groups = useMemo(() => {
    if (sort === 'naissance') {
      const by = (p: Person) => year(p.birth?.date_gedcom) ?? year(p.death?.date_gedcom) ?? 9999;
      const sorted = [...list].sort((a, b) => by(a) - by(b));
      const m = new Map<string, Person[]>();
      for (const p of sorted) { const y = by(p), k = y === 9999 ? 'Dates inconnues' : `${Math.floor(y / 25) * 25} – ${Math.floor(y / 25) * 25 + 24}`; m.set(k, [...(m.get(k) ?? []), p]); }
      return [...m];
    }
    const m = new Map<string, Person[]>();
    for (const p of list) { const k = p.last || 'Sans nom de famille'; m.set(k, [...(m.get(k) ?? []), p]); }
    return [...m].sort((a, b) => (a[0] === 'Sans nom de famille' ? 1 : b[0] === 'Sans nom de famille' ? -1 : b[1].length - a[1].length || a[0].localeCompare(b[0], 'fr')))
      .map(([k, ps]) => [k, ps.sort((a, b) => (year(a.birth?.date_gedcom) ?? 3000) - (year(b.birth?.date_gedcom) ?? 3000))] as [string, Person[]]);
  }, [list, sort]);

  return (
    <div className={`absolute inset-0 overflow-y-auto ${padRight ? 'lg:pr-[470px]' : ''}`}>
      <div className="mx-auto max-w-6xl px-4 pb-16 pt-6 lg:px-10 lg:pt-10">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="font-display text-4xl font-semibold tracking-tight text-ink lg:text-5xl">Personnes</h1>
            <p className="mt-2 text-ink-2">{list.length} fiche{list.length > 1 ? 's' : ''} · {groups.length} {sort === 'famille' ? 'noms de famille' : 'périodes'}</p>
          </div>
          <div className="flex rounded-full border border-line bg-surface p-1 text-sm shadow-card">
            {(['famille', 'naissance'] as const).map(s => (
              <button key={s} onClick={() => setSort(s)} className={`rounded-full px-3.5 py-1.5 font-medium transition ${sort === s ? 'bg-ink text-paper' : 'text-ink-2 hover:text-ink'}`}>
                {s === 'famille' ? 'Par famille' : 'Par époque'}
              </button>
            ))}
          </div>
        </div>

        <div className="sticky top-0 z-10 -mx-4 mt-6 bg-paper/85 px-4 py-3 backdrop-blur-xl lg:-mx-10 lg:px-10">
          <label className="flex items-center gap-3 rounded-2xl border border-line bg-surface px-4 py-3 shadow-card focus-within:border-line-2">
            <Search className="size-[18px] text-muted" />
            <input value={q} onChange={e => setQ(e.target.value)} placeholder="Nom, prénom, lieu, année…" className="w-full bg-transparent text-[15px] text-ink outline-none placeholder:text-muted" />
          </label>
          <div className="no-scrollbar mt-3 flex gap-2 overflow-x-auto">
            {CHIPS.map(c => (
              <button key={c} onClick={() => setBranch(c)} className={`shrink-0 rounded-full border px-3 py-1 text-[13px] font-medium transition ${branch === c ? 'border-ink bg-ink text-paper' : 'border-line bg-surface text-ink-2 hover:text-ink'}`}>
                {c === 'all' ? 'Tous' : branchShort(api.model, api.me, c)}
              </button>
            ))}
          </div>
        </div>

        {groups.map(([name, ps]) => (
          <section key={name} className="mt-8">
            <h2 className="mb-3 flex items-baseline gap-3 border-b border-line pb-2">
              <span className="font-display text-2xl font-semibold italic text-ink">{name}</span>
              <span className="tabular text-sm text-muted">{ps.length}</span>
            </h2>
            <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
              {ps.map(p => <Row key={p.id} p={p} role={api.roleOf(p.id)} active={p.id === selected} onOpen={() => api.openPerson(p.id)} />)}
            </div>
          </section>
        ))}
        {!list.length && <p className="mt-16 text-center text-muted">Aucune fiche ne correspond.</p>}
      </div>
    </div>
  );
}

function Row({ p, role, active, onOpen }: { p: Person; role: string; active: boolean; onOpen: () => void }) {
  const by = year(p.birth?.date_gedcom), dy = year(p.death?.date_gedcom);
  const at = (y: number) => ((y - MIN) / (MAX - MIN)) * 100;
  return (
    <button onClick={onOpen} className={`branch-${p.branch} group flex items-center gap-3 rounded-2xl border bg-surface p-3 text-left shadow-card transition hover:-translate-y-0.5 hover:shadow-float ${active ? 'border-transparent ring-2 ring-[var(--b)]' : 'border-line'}`}>
      <Monogram p={p} size={44} />
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1.5">
          <span className="truncate text-[15px] font-medium text-ink">{p.full}</span>
          {p.uncertain && <span className="grid size-4 shrink-0 place-items-center rounded-full bg-wine text-[9px] font-bold text-paper">?</span>}
          {p.docs.length > 0 && <Paperclip className="size-3.5 shrink-0 text-ink-2" />}
        </span>
        <span className="block truncate text-[12.5px] text-muted">{[role, p.span].filter(Boolean).join(' · ')}</span>
        <span className="relative mt-2 block h-1 rounded-full bg-paper-2" aria-hidden>
          {by && dy && <span className="absolute inset-y-0 rounded-full" style={{ left: at(by) + '%', width: Math.max(1.5, at(dy) - at(by)) + '%', background: 'var(--b)' }} />}
          {by && !dy && <span className="absolute inset-y-0 rounded-full" style={{ left: at(by) + '%', width: '14%', background: 'linear-gradient(90deg, var(--b), transparent)' }} />}
          {!by && dy && <span className="absolute -top-0.5 size-2 rounded-full" style={{ left: at(dy) + '%', background: 'var(--b)' }} />}
        </span>
      </span>
    </button>
  );
}
