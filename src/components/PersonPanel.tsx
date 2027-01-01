import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { motion, useDragControls } from 'motion/react';
import {
  Crosshair, Briefcase, ChevronRight, ClipboardList, ExternalLink, FileText, Flower2, GitFork, Heart, HeartHandshake,
  Link2, MapPin, Paperclip, Split, Sprout, UserRound, X, ZoomIn,
} from 'lucide-react';
import type { AppApi } from '../App';
import type { Doc, LifeEvent, Model, Person, RelKind } from '../lib/model';
import { frDate, place } from '../lib/dates';
import { genLabel, type EventKind } from '../lib/tree';
import { photosOf } from '../lib/photos';
import { carnet, type FamilyPhoto } from '../lib/carnet';
import { branchLabels, deName, kinship } from '../lib/kinship';
import { households } from '../lib/identity';
import { AddedBy } from './AddCard';
import { FamilyNotes, FamilyPhotos, PhotoViewer } from './Carnet';
import { Badge, Monogram, SectionTitle } from './ui';

export const EVENT_ICON: Record<EventKind, typeof Sprout> = {
  naissance: Sprout, mariage: Heart, deces: Flower2, recensement: ClipboardList, metier: Briefcase, adoption: HeartHandshake, divorce: Split,
};
const REL_TITLES: Record<RelKind, string> = { parent: 'Parents', union: 'Unions', child: 'Enfants', sibling: 'Frères et sœurs', link: 'Entourage' };

export function PersonPanel({ api, id }: { api: AppApi; id: number }) {
  const scroller = useRef<HTMLDivElement>(null);
  useEffect(() => { scroller.current?.scrollTo({ top: 0 }); }, [id]);
  const drag = useDragControls();

  if (api.desktop) {
    return (
      <motion.aside
        initial={{ x: 40, opacity: 0 }} animate={{ x: 0, opacity: 1 }} exit={{ x: 40, opacity: 0 }}
        transition={{ type: 'spring', stiffness: 380, damping: 34 }}
        className="absolute bottom-3 right-3 top-3 z-20 flex w-[452px] flex-col overflow-hidden rounded-[28px] border border-line bg-surface shadow-float"
        aria-label="Fiche"
      >
        <div ref={scroller} className="sheet-scroll flex-1 overflow-y-auto px-7 pb-10 pt-6">
          <PersonContent api={api} id={id} />
        </div>
      </motion.aside>
    );
  }
  return (
    <>
      <motion.div className="fixed inset-0 z-30 bg-[oklch(20%_0.02_255/0.25)]" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={api.closePerson} />
      <motion.aside
        drag="y" dragControls={drag} dragListener={false} dragConstraints={{ top: 0, bottom: 0 }} dragElastic={{ top: 0.05, bottom: 0.9 }}
        onDragEnd={(_, i) => { if (i.offset.y > 110 || i.velocity.y > 600) api.closePerson(); }}
        initial={{ y: '100%' }} animate={{ y: 0 }} exit={{ y: '100%' }}
        transition={{ type: 'spring', stiffness: 360, damping: 36 }}
        className="fixed inset-x-0 bottom-0 z-40 flex max-h-[86dvh] flex-col rounded-t-[28px] border-t border-line bg-surface shadow-float"
        aria-label="Fiche"
      >
        <div className="flex shrink-0 cursor-grab touch-none justify-center pb-1 pt-2.5" onPointerDown={e => drag.start(e)}>
          <span className="h-1.5 w-11 rounded-full bg-line-2" />
        </div>
        <div ref={scroller} className="sheet-scroll flex-1 overflow-y-auto px-5 pb-[calc(2.5rem+env(safe-area-inset-bottom))]">
          <PersonContent api={api} id={id} onHeaderPointerDown={e => drag.start(e)} />
        </div>
      </motion.aside>
    </>
  );
}

function PersonContent({ api, id, onHeaderPointerDown }: { api: AppApi; id: number; onHeaderPointerDown?: (e: React.PointerEvent) => void }) {
  const { model } = api;
  const p = model.byId.get(id)!;
  const labels = branchLabels(model, api.me);
  const path = api.me ? kinship(model, api.me, id)?.path ?? [] : [];
  const canBeMe = !api.me && !api.account && households(model).some(h => h.people.some(x => x.id === id));
  const events = model.events(id);
  const rels = model.relations(id);
  const photos = photosOf(model, id);
  const groups = (['parent', 'union', 'child', 'sibling', 'link'] as RelKind[]).map(k => [k, rels.filter(r => r.kind === k)] as const).filter(([, l]) => l.length);
  const docFor = (e: LifeEvent) => p.docs.find(d => d.type === e.kind && Math.abs(d.annee - (Math.floor(e.sort / 10000))) <= 0 && d.people.includes(id));
  // Un texte peut citer l'acte d'un proche : il s'ouvre alors seul.
  const openDoc = (d: Doc, page = 0) => {
    const list = p.docs.includes(d) ? p.docs : [d];
    api.openDoc({ docIds: list.map(x => x.id), doc: list.indexOf(d), page });
  };
  const sourceList = useRef<HTMLOListElement>(null);
  const [lit, setLit] = useState<number | null>(null);
  useEffect(() => { setLit(null); }, [id]);
  const showSource = (sid: number) => {
    setLit(sid);
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    sourceList.current?.querySelector(`[data-source="${sid}"]`)?.scrollIntoView({ behavior: calm ? 'auto' : 'smooth', block: 'center' });
  };
  const cite = (ids: number[]) => <Cite ids={ids} model={model} onOpen={showSource} />;
  const [photo, setPhoto] = useState<FamilyPhoto | null>(null);
  const portrait = useSyncExternalStore(carnet.subscribe, carnet.state).photos.filter(f => f.personne === id && f.statut === 'publiee').at(-1);

  return (
    <article className={`branch-${p.branch}`}>
      <div className="flex items-center justify-between gap-3" onPointerDown={onHeaderPointerDown}>
        <span className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.16em]" style={{ color: 'var(--b)' }}>
          <span className="size-1.5 rounded-full" style={{ background: 'var(--b)' }} />
          {api.roleOf(id) || labels[p.branch]}
        </span>
        <button onClick={api.closePerson} aria-label="Fermer la fiche" className="-mr-2 grid size-9 place-items-center rounded-full text-muted transition hover:bg-paper-2 hover:text-ink">
          <X className="size-5" />
        </button>
      </div>

      <header className="mt-4 flex items-start gap-4" onPointerDown={onHeaderPointerDown}>
        {portrait ? (
          <button onClick={() => setPhoto(portrait)} onPointerDown={e => e.stopPropagation()} aria-label={'Agrandir la photo ' + deName(p.short)} className="tilt shrink-0 rounded-full"
            onPointerMove={e => {
              const r = e.currentTarget.getBoundingClientRect();
              e.currentTarget.style.setProperty('--tx', String((e.clientX - r.left) / r.width - 0.5));
              e.currentTarget.style.setProperty('--ty', String((e.clientY - r.top) / r.height - 0.5));
            }}
            onPointerLeave={e => { e.currentTarget.style.removeProperty('--tx'); e.currentTarget.style.removeProperty('--ty'); }}>
            <Monogram p={p} size={92} ring />
          </button>
        ) : <Monogram p={p} size={64} ring />}
        <div className="min-w-0 pt-1">
          <h2 className="font-display text-[28px] font-semibold leading-[1.08] tracking-tight text-ink" style={{ textWrap: 'balance' }}>{p.full}</h2>
          {p.disambig && <p className="mt-1 text-sm text-muted">{p.disambig}</p>}
          <p className="tabular mt-1.5 text-[15px] text-ink-2">{p.span || 'Dates à retrouver'}{p.age && <span className="text-muted"> · {p.age}</span>}</p>
          <div className="mt-3 flex flex-wrap gap-1.5">
            <Badge tone={p.branch === 'pat' ? 'pat' : p.branch === 'mat' ? 'mat' : p.branch === 'conj' ? 'conj' : p.branch === 'core' ? 'gold' : 'muted'}>{labels[p.branch]}</Badge>
            {p.row != null && <Badge>Génération {genLabel(p.row)}</Badge>}
            {p.uncertain && <Badge tone="warn">À confirmer</Badge>}
          </div>
          {p.row != null && (
            <button onClick={() => api.centerOn(id)} className="mr-2 mt-3 inline-flex items-center gap-2 rounded-full border border-line bg-surface px-3.5 py-1.5 text-[13px] font-medium text-ink shadow-card transition hover:border-line-2 active:scale-95">
              <Crosshair className="size-4 text-gold" />Centrer l’arbre sur {p.short}
            </button>
          )}
          {p.birth?.lieu && (
            <button onClick={() => api.focusOnMap(id)} className="mt-3 inline-flex items-center gap-2 rounded-full border border-line bg-surface px-3.5 py-1.5 text-[13px] font-medium text-ink shadow-card transition hover:border-line-2 active:scale-95">
              <MapPin className="size-4 text-gold" />Voir sur la carte
            </button>
          )}
          {canBeMe && (
            <button onClick={() => api.chooseMe(id)} className="ml-2 mt-3 inline-flex items-center gap-2 rounded-full border border-line bg-surface px-3.5 py-1.5 text-[13px] font-medium text-ink shadow-card transition hover:border-line-2 active:scale-95">
              <UserRound className="size-4 text-gold" />C’est moi
            </button>
          )}
        </div>
      </header>

      {path.length > 2 && (
        <nav aria-label="Le chemin jusqu’à vous" className="mt-5 flex flex-wrap items-center gap-x-1 gap-y-0.5 rounded-2xl bg-paper-2/70 px-4 py-2.5 text-[13.5px]">
          {path.map((i, n) => (
            <span key={i} className="flex items-center gap-1">
              {n > 0 && <ChevronRight className="size-3.5 text-muted" aria-hidden />}
              {i === id ? <span className="py-1 font-semibold text-ink">{p.short}</span> : (
                <button onClick={() => api.openPerson(i, { reveal: true })} className="rounded py-1 font-medium text-ink-2 underline-offset-2 hover:text-ink hover:underline">
                  {n ? model.byId.get(i)!.short : 'Vous'}
                </button>
              )}
            </span>
          ))}
        </nav>
      )}

      <AddedBy key={'ajout' + id} api={api} id={id} />

      {(p.birth || p.death) && (
        <dl className={`mt-6 grid gap-px overflow-hidden rounded-2xl border border-line bg-line ${p.birth && p.death ? 'grid-cols-2' : 'grid-cols-1'}`}>
          {[['Naissance', p.birth], ['Décès', p.death]].filter(([, e]) => e).map(([label, e]) => {
            const ev = e as Person['birth'];
            return (
              <div key={label as string} className="bg-paper/60 px-4 py-3">
                <dt className="text-[11px] font-semibold uppercase tracking-[0.12em] text-muted">{label as string}</dt>
                <dd className="mt-1 text-[14px] leading-snug text-ink">{frDate(ev?.date_gedcom) || 'Date à retrouver'}{ev && cite([ev.source])}</dd>
                {ev?.lieu && <dd className="mt-0.5 text-[12.5px] leading-snug text-muted">{place(ev.lieu)}</dd>}
              </div>
            );
          })}
        </dl>
      )}

      {p.life.length > 0 && (
        <>
          <SectionTitle>Sa vie</SectionTitle>
          <div className="space-y-3 font-display text-[16.5px] leading-[1.6] text-ink" style={{ textWrap: 'pretty' }}>
            {p.life.map((t, n) => <p key={t}>{t}{cite(p.lifeSources[n] ?? [])}</p>)}
          </div>
        </>
      )}

      <FamilyPhotos key={'photos' + id} api={api} id={id} onOpen={setPhoto} />
      <FamilyNotes key={'notes' + id} api={api} id={id} />

      {p.docs.length > 0 && (
        <>
          <SectionTitle count={p.docs.reduce((n, d) => n + d.pages.length, 0)}>Actes numérisés</SectionTitle>
          <div className="no-scrollbar -mx-5 flex snap-x scroll-px-5 gap-3 overflow-x-auto px-5 pb-2 lg:-mx-7 lg:scroll-px-7 lg:px-7">
            {p.docs.flatMap(d => d.pages.map((pg, i) => (
              <button key={d.id + i} onClick={() => openDoc(d, i)} className="group relative shrink-0 snap-start text-left">
                <div className="relative h-52 overflow-hidden rounded-2xl border border-line bg-paper-2 shadow-card transition group-hover:shadow-float group-active:scale-[0.98]"
                  style={{ aspectRatio: `${pg.w} / ${pg.h}`, maxWidth: 300 }}>
                  <img src={pg.thumb} alt={d.titre} loading="lazy" decoding="async" className="size-full object-cover transition duration-500 group-hover:scale-[1.04]" />
                  <span className="absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-black/45 to-transparent" />
                  <span className="absolute bottom-2 right-2 grid size-8 place-items-center rounded-full bg-white/90 text-black shadow-card transition group-hover:scale-110"><ZoomIn className="size-4" /></span>
                  {d.pages.length > 1 && <span className="absolute left-2 top-2 rounded-full bg-black/55 px-2 py-0.5 text-[10px] font-semibold text-white backdrop-blur">{i + 1}/{d.pages.length}</span>}
                </div>
                <p className="mt-2 max-w-[150px] text-[12.5px] font-medium leading-snug text-ink">{d.titre}</p>
                <p className="max-w-[150px] text-[11.5px] leading-snug text-muted">{d.annee}</p>
              </button>
            )))}
          </div>
        </>
      )}

      {photos.length > 0 && (
        <>
          <SectionTitle count={photos.length}>Ses lieux</SectionTitle>
          <div className="no-scrollbar -mx-5 flex snap-x scroll-px-5 gap-3 overflow-x-auto px-5 pb-2 lg:-mx-7 lg:scroll-px-7 lg:px-7">
            {photos.map(f => (
              <figure key={f.id} className={`shrink-0 snap-start ${f.h > f.w ? 'w-[170px]' : 'w-[270px]'}`}>
                <img src={`/archive/lieux/${f.id}.webp`} alt={`${f.titre}. ${f.legende}`} width={f.w} height={f.h} loading="lazy" decoding="async"
                  className="h-48 w-full rounded-2xl border border-line bg-paper-2 object-cover shadow-card" />
                <figcaption className="mt-2 text-[12.5px] leading-snug text-ink-2">
                  <span className="block font-medium text-ink">{f.titre}</span>
                  {f.legende}
                  <a href={f.url} target="_blank" rel="noopener noreferrer" className="mt-0.5 block text-[11px] text-muted underline-offset-2 hover:text-ink hover:underline">
                    {f.auteur} · {f.licence}
                  </a>
                </figcaption>
              </figure>
            ))}
          </div>
        </>
      )}

      {events.length > 0 && (
        <>
          <SectionTitle>Parcours</SectionTitle>
          <ol className="relative ml-1 border-l border-line pl-6">
            {events.map(e => {
              const Icon = EVENT_ICON[e.kind], d = docFor(e);
              return (
                <li key={e.key + e.label} className="relative pb-5 last:pb-0">
                  <span className="absolute -left-[37px] top-0 grid size-6 place-items-center rounded-full border border-line bg-surface text-[var(--b)]"><Icon className="size-3.5" strokeWidth={2} /></span>
                  <p className="tabular text-[12px] font-semibold text-muted">{frDate(e.date)}</p>
                  <p className="text-[14.5px] leading-snug text-ink">{e.label}{cite([e.source])}</p>
                  {e.place && <p className="text-[12.5px] leading-snug text-muted">{e.place}</p>}
                  {d && (
                    <button onClick={() => openDoc(d)} className="mt-1.5 inline-flex items-center gap-1.5 rounded-full border border-line bg-paper/60 px-2.5 py-1 text-[11.5px] font-medium text-ink-2 hover:border-line-2 hover:text-ink">
                      <Paperclip className="size-3" />{d.type === 'recensement' ? 'Voir l’extrait' : 'Voir l’acte'}
                    </button>
                  )}
                </li>
              );
            })}
          </ol>
        </>
      )}

      {p.notice && (
        <>
          <SectionTitle>Détails des actes et pistes</SectionTitle>
          <div className="space-y-2.5 text-[14px] leading-[1.6] text-ink-2" style={{ textWrap: 'pretty' }}>
            <p>{p.notice}{cite(p.noticeSources)}</p>
          </div>
        </>
      )}

      {groups.map(([kind, list]) => (
        <section key={kind}>
          <SectionTitle count={list.length}>{REL_TITLES[kind]}</SectionTitle>
          <div className="-mx-2 space-y-0.5">
            {list.map(r => {
              const q = model.byId.get(r.id)!;
              return (
                <button key={r.id} onClick={() => api.openPerson(r.id, { reveal: true })} className="group flex w-full items-center gap-3 rounded-2xl px-2 py-2 text-left transition hover:bg-paper-2">
                  <Monogram p={q} size={38} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[14.5px] font-medium text-ink">{q.full}</span>
                    <span className="block truncate text-[12.5px] text-muted">
                      {r.year ? <span className="text-gold">⚭ {r.year} · </span> : null}{r.label}{q.span ? ' · ' + q.span : ''}
                    </span>
                  </span>
                  {r.uncertain && <span className="grid size-5 shrink-0 place-items-center rounded-full bg-[color-mix(in_oklch,var(--wine)_14%,transparent)] text-[11px] font-bold text-wine" title="À confirmer">?</span>}
                  <ChevronRight className="size-4 shrink-0 text-muted transition group-hover:translate-x-0.5 group-hover:text-ink" />
                </button>
              );
            })}
          </div>
        </section>
      ))}

      <SectionTitle count={p.sources.length}>Sources</SectionTitle>
      <ol ref={sourceList} className="space-y-2">
        {p.sources.map(sid => {
          const s = model.sources.get(sid)!;
          const doc = s.docId ? model.docs.find(d => d.id === s.docId) : null;
          return (
            <li key={sid} data-source={sid} className={`flex gap-3 rounded-2xl border px-3.5 py-3 text-[13px] leading-snug text-ink-2 transition-colors duration-500 ${lit === sid ? 'border-gold bg-[color-mix(in_oklch,var(--gold)_12%,transparent)]' : 'border-line bg-paper/50'}`}>
              <span className="tabular mt-px shrink-0 text-[11px] font-semibold text-muted">[{sid}]</span>
              <span className="min-w-0 flex-1">
                {s.text}
                {(s.url || doc) && (
                  <span className="mt-2 flex flex-wrap gap-2">
                    {doc && (
                      <button onClick={() => openDoc(doc)} className="inline-flex items-center gap-1.5 rounded-full bg-ink px-2.5 py-1 text-[11.5px] font-medium text-paper">
                        <FileText className="size-3" />{doc.type === 'recensement' ? 'Voir l’extrait' : 'Voir l’acte'}
                      </button>
                    )}
                    {s.url && (
                      <a href={s.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface px-2.5 py-1 text-[11.5px] font-medium text-ink-2 hover:text-ink">
                        <ExternalLink className="size-3" />{new URL(s.url).hostname.replace(/^www\./, '')}
                      </a>
                    )}
                  </span>
                )}
              </span>
            </li>
          );
        })}
      </ol>

      <div className="mt-8 flex flex-wrap gap-2">
        {p.row != null && (
          <button onClick={() => api.openPerson(id, { reveal: true, view: 'arbre' })} className="inline-flex items-center gap-2 rounded-full bg-ink px-4 py-2 text-sm font-medium text-paper shadow-card active:scale-95">
            <GitFork className="size-4" />Voir dans l’arbre
          </button>
        )}
        <CopyLink id={id} />
      </div>
      {photo && <PhotoViewer photo={photo} onClose={() => setPhoto(null)} />}
    </article>
  );
}

/** Numéros des sources d'une information ; un clic mène à la source, plus bas dans la fiche. */
function Cite({ ids, model, onOpen }: { ids: number[]; model: Model; onOpen: (sid: number) => void }) {
  return (
    <span className="tabular ml-1 whitespace-normal font-sans text-[11px] font-medium leading-none">
      {ids.map(sid => (
        <button key={sid} onClick={() => onOpen(sid)} title={model.sources.get(sid)?.text} aria-label={`Source ${sid} : ${model.sources.get(sid)?.text ?? ''}`}
          className="rounded px-0.5 py-1 text-muted underline-offset-2 transition hover:text-gold hover:underline">
          [{sid}]
        </button>
      ))}
    </span>
  );
}

function CopyLink({ id }: { id: number }) {
  const [done, setDone] = useState(false);
  return (
    <button
      onClick={async () => {
        const url = location.origin + '/#/arbre/' + id;
        try { await navigator.clipboard.writeText(url); setDone(true); setTimeout(() => setDone(false), 1800); } catch { /* refusé */ }
      }}
      className="inline-flex items-center gap-2 rounded-full border border-line px-4 py-2 text-sm font-medium text-ink-2 hover:text-ink active:scale-95"
    >
      <Link2 className="size-4" />{done ? 'Lien copié' : 'Copier le lien'}
    </button>
  );
}
