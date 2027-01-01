import { useMemo, useState } from 'react';
import type { AppApi } from '../App';
import { frDate } from '../lib/dates';
import type { EventKind } from '../lib/tree';
import type { LifeEvent } from '../lib/model';
import { ModeSwitch, saveMode, savedMode, type Mode } from './ModeSwitch';
import { EVENT_ICON } from './PersonPanel';
import { RiverView } from './RiverView';
import { Monogram } from './ui';

const KINDS: { id: EventKind | 'all'; label: string }[] = [
  { id: 'all', label: 'Tout' }, { id: 'naissance', label: 'Naissances' }, { id: 'mariage', label: 'Mariages' },
  { id: 'deces', label: 'Décès' }, { id: 'recensement', label: 'Recensements' },
];

/** Liste des événements, ou rivière des vies. */
export function TimelinePage({ api, padRight }: { api: AppApi; padRight: boolean }) {
  const [mode, setMode] = useState<Mode<'chronologie'>>(() => savedMode('chronologie'));
  const View = mode === 'riviere' ? RiverView : Timeline;
  return <View api={api} padRight={padRight} modes={<ModeSwitch page="chronologie" mode={mode} onMode={m => { saveMode(m, 'chronologie'); setMode(m); }} />} />;
}

function Timeline({ api, padRight, modes }: { api: AppApi; padRight: boolean; modes: React.ReactNode }) {
  const { model } = api;
  const [kind, setKind] = useState<EventKind | 'all'>('all');
  const events = useMemo(() => model.timeline.filter(e => kind === 'all' || e.kind === kind), [model, kind]);
  const decades = useMemo(() => {
    const m = new Map<number, LifeEvent[]>();
    for (const e of events) { const d = Math.floor(e.sort / 100000) * 10; m.set(d, [...(m.get(d) ?? []), e]); }
    return [...m];
  }, [events]);
  const count = (k: EventKind | 'all') => model.timeline.filter(e => k === 'all' || e.kind === k).length;
  const docFor = (e: LifeEvent) => model.docs.find(d => d.type === e.kind && d.annee === Math.floor(e.sort / 10000) && e.ids.some(i => d.people.includes(i)));

  return (
    <div className={`absolute inset-0 overflow-y-auto ${padRight ? 'lg:pr-[470px]' : ''}`}>
      <div className="mx-auto max-w-3xl px-4 pb-20 pt-6 lg:px-10 lg:pt-10">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="font-display text-4xl font-semibold tracking-tight text-ink lg:text-5xl">Chronologie</h1>
          {modes}
        </div>
        <p className="mt-2 text-ink-2">De {decades[0]?.[0] ?? '—'} à aujourd’hui · {events.length} événements datés</p>
        <div className="no-scrollbar sticky top-0 z-10 -mx-4 mt-5 flex gap-2 overflow-x-auto bg-paper/85 px-4 py-3 backdrop-blur-xl lg:-mx-10 lg:px-10">
          {KINDS.map(k => (
            <button key={k.id} onClick={() => setKind(k.id)} className={`flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1 text-[13px] font-medium transition ${kind === k.id ? 'border-ink bg-ink text-paper' : 'border-line bg-surface text-ink-2 hover:text-ink'}`}>
              {k.label}<span className="tabular opacity-60">{count(k.id)}</span>
            </button>
          ))}
        </div>

        <div className="relative mt-4">
          <span className="absolute bottom-0 left-[22px] top-2 w-px bg-gradient-to-b from-line-2 via-line to-transparent lg:left-[86px]" aria-hidden />
          {decades.map(([decade, list]) => (
            <section key={decade} className="relative">
              <h2 className="sticky top-[60px] z-[5] -ml-1 mb-2 mt-8 inline-flex rounded-full bg-paper/90 px-1 font-display text-3xl font-semibold italic text-ink backdrop-blur lg:ml-0 lg:w-[72px] lg:justify-end lg:text-2xl">
                {decade}<span className="text-muted">s</span>
              </h2>
              <ol className="space-y-3">
                {list.map(e => {
                  const Icon = EVENT_ICON[e.kind], d = docFor(e);
                  const first = model.byId.get(e.ids[0])!;
                  return (
                    <li key={e.key + e.label} className={`branch-${first.branch} relative flex gap-4 lg:gap-0`}>
                      <span className="hidden w-[72px] shrink-0 pt-3 text-right text-[12px] font-semibold text-muted lg:block">{frDate(e.date, true)}</span>
                      <span className="relative z-[1] mt-2.5 grid size-[30px] shrink-0 place-items-center rounded-full border border-line bg-surface text-[var(--b)] shadow-card lg:mx-[14px]">
                        <Icon className="size-4" strokeWidth={2} />
                      </span>
                      <div className="min-w-0 flex-1 rounded-2xl border border-line bg-surface p-3.5 shadow-card">
                        <p className="tabular text-[12px] font-semibold text-muted lg:hidden">{frDate(e.date)}</p>
                        <p className="text-[15px] font-medium leading-snug text-ink">{e.label}</p>
                        {e.place && <p className="mt-0.5 text-[13px] text-muted">{e.place}</p>}
                        <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                          {e.ids.map(i => {
                            const p = model.byId.get(i)!;
                            return (
                              <button key={i} onClick={() => api.openPerson(i)} className="flex items-center gap-1.5 rounded-full border border-line py-0.5 pl-0.5 pr-2.5 text-[12px] text-ink-2 transition hover:border-line-2 hover:text-ink">
                                <Monogram p={p} size={22} />{p.short}
                              </button>
                            );
                          })}
                          {d && (
                            <button onClick={() => api.openDoc({ docIds: [d.id], doc: 0, page: 0 })} className="ml-auto h-12 overflow-hidden rounded-lg border border-line shadow-card transition hover:scale-105" style={{ aspectRatio: `${d.pages[0].w} / ${d.pages[0].h}` }} aria-label={'Voir : ' + d.titre}>
                              <img src={d.pages[0].thumb} alt="" className="size-full object-cover" loading="lazy" />
                            </button>
                          )}
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ol>
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}
