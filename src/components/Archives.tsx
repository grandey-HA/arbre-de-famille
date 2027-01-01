import { useMemo, useState } from 'react';
import { ExternalLink, FileText, Search, ZoomIn } from 'lucide-react';
import type { AppApi } from '../App';
import { DOC_TYPE, norm } from '../lib/model';
import { Monogram } from './ui';

export function Archives({ api, padRight }: { api: AppApi; padRight: boolean }) {
  const { model } = api;
  const docs = useMemo(() => [...model.docs].sort((a, b) => a.annee - b.annee), [model]);
  const [q, setQ] = useState('');
  const sources = useMemo(() => {
    const t = norm(q);
    return [...model.sources.values()].filter(s => !t || norm(s.text).includes(t));
  }, [model, q]);
  const open = (i: number) => api.openDoc({ docIds: docs.map(d => d.id), doc: i, page: 0 });

  return (
    <div className={`absolute inset-0 overflow-y-auto ${padRight ? 'lg:pr-[470px]' : ''}`}>
      <div className="mx-auto max-w-6xl px-4 pb-20 pt-6 lg:px-10 lg:pt-10">
        <h1 className="font-display text-4xl font-semibold tracking-tight text-ink lg:text-5xl">Actes numérisés</h1>
        <p className="mt-2 max-w-2xl text-ink-2" style={{ textWrap: 'pretty' }}>
          {docs.length} documents, actes d’état civil et recensements, {model.stats.pages} pages. Touchez une page pour l’ouvrir en plein écran et zoomer jusqu’à la plume du greffier.
        </p>

        <div className="mt-8 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 lg:gap-6">
          {docs.map((d, i) => (
            <article key={d.id} className="group">
              <button onClick={() => open(i)} className="relative block w-full overflow-hidden rounded-2xl border border-line bg-paper-2 shadow-card transition duration-300 hover:-translate-y-1 hover:shadow-float" style={{ aspectRatio: '3 / 4' }} aria-label={'Ouvrir : ' + d.titre}>
                <img src={d.pages[0].thumb} alt="" loading="lazy" className="size-full object-cover object-top transition duration-700 group-hover:scale-105" />
                <span className="absolute inset-0 bg-gradient-to-t from-black/60 via-black/0 to-black/0" />
                <span className="absolute left-3 top-3 rounded-full bg-surface/90 px-2.5 py-0.5 text-[11px] font-semibold text-ink backdrop-blur">{DOC_TYPE[d.type]}</span>
                {d.pages.length > 1 && <span className="absolute right-3 top-3 rounded-full bg-black/55 px-2 py-0.5 text-[11px] font-semibold text-white">{d.pages.length} pages</span>}
                <span className="absolute bottom-3 left-3 font-display text-3xl font-semibold text-white drop-shadow">{d.annee}</span>
                <span className="absolute bottom-3 right-3 grid size-9 place-items-center rounded-full bg-white/90 text-black opacity-0 transition group-hover:opacity-100"><ZoomIn className="size-4" /></span>
              </button>
              <h2 className="mt-3 text-[14.5px] font-medium leading-snug text-ink">{d.titre}</h2>
              <p className="mt-0.5 text-[12.5px] leading-snug text-muted">{d.detail}</p>
              <div className="mt-2 flex -space-x-1.5">
                {d.people.slice(0, 6).map(i => {
                  const p = model.byId.get(i)!;
                  return <button key={i} onClick={() => api.openPerson(i)} title={p.full} className="rounded-full ring-2 ring-paper transition hover:z-10 hover:scale-110"><Monogram p={p} size={26} /></button>;
                })}
                {d.people.length > 6 && <span className="grid size-[26px] place-items-center rounded-full bg-paper-2 text-[10px] font-semibold text-muted ring-2 ring-paper">+{d.people.length - 6}</span>}
              </div>
            </article>
          ))}
        </div>

        <section className="mt-16">
          <div className="flex flex-wrap items-end justify-between gap-4 border-b border-line pb-3">
            <div>
              <h2 className="font-display text-3xl font-semibold tracking-tight text-ink">Toutes les sources</h2>
              <p className="mt-1 text-sm text-muted">{model.stats.sources} références · registres en ligne, recensements, récit familial</p>
            </div>
            <label className="flex w-full items-center gap-2 rounded-full border border-line bg-surface px-3.5 py-2 sm:w-72">
              <Search className="size-4 text-muted" />
              <input value={q} onChange={e => setQ(e.target.value)} placeholder="Commune, cote, année…" className="w-full bg-transparent text-sm outline-none placeholder:text-muted" />
            </label>
          </div>
          <ol className="mt-4 divide-y divide-line">
            {sources.map(s => {
              const di = s.docId ? docs.findIndex(d => d.id === s.docId) : -1;
              const who = model.people.filter(p => p.sources.includes(s.id));
              return (
                <li key={s.id} className="flex gap-4 py-3.5">
                  <span className="tabular w-8 shrink-0 pt-0.5 text-right text-xs font-semibold text-muted">{s.id}</span>
                  <div className="min-w-0 flex-1">
                    <p className="text-[14px] leading-snug text-ink-2">{s.text}</p>
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      {di >= 0 && <button onClick={() => open(di)} className="inline-flex items-center gap-1.5 rounded-full bg-ink px-2.5 py-1 text-[11.5px] font-medium text-paper"><FileText className="size-3" />{docs[di].type === 'recensement' ? 'Voir l’extrait' : 'Voir l’acte'}</button>}
                      {s.url && <a href={s.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 rounded-full border border-line px-2.5 py-1 text-[11.5px] font-medium text-ink-2 hover:text-ink"><ExternalLink className="size-3" />{new URL(s.url).hostname.replace(/^www\./, '')}</a>}
                      <span className="text-[12px] text-muted">{who.slice(0, 4).map(p => p.short).join(', ')}{who.length > 4 ? ` +${who.length - 4}` : ''}</span>
                    </div>
                  </div>
                </li>
              );
            })}
          </ol>
        </section>
      </div>
    </div>
  );
}
