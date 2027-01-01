import { useState, useSyncExternalStore } from 'react';
import { motion } from 'motion/react';
import { Download, Upload, X } from 'lucide-react';
import type { AppApi } from '../App';
import { carnet } from '../lib/carnet';
import { annotated, exportNotes, importNotes, onNotesChange, saveNote } from '../lib/notes';
import { NoteState, dayOf } from './Carnet';
import { Monogram } from './ui';

let cache = '';
const snapshot = () => { const s = JSON.stringify(annotated()); if (s !== cache) cache = s; return cache; };

/** Toutes les notes de la famille, la plus récente d'abord, puis celles restées sur cet appareil. */
export function Notebook({ api, onClose }: { api: AppApi; onClose: () => void }) {
  const { notes, ready, error } = useSyncExternalStore(carnet.subscribe, carnet.state);
  const own = JSON.parse(useSyncExternalStore(onNotesChange, snapshot)) as ReturnType<typeof annotated>;
  const [report, setReport] = useState(''), [busy, setBusy] = useState(false);
  const rows = notes.filter(n => api.model.byId.has(n.personne)).sort((a, b) => b.date.localeCompare(a.date));
  const open = (id: number) => { onClose(); api.openPerson(id, { reveal: true }); };
  const shareAll = async () => {
    setBusy(true);
    let n = 0;
    try {
      for (const r of own) { await carnet.addNote(r.id, r.note); saveNote(r.id, ''); n++; }
      setReport(`${n} note${n > 1 ? 's' : ''} partagée${n > 1 ? 's' : ''}`);
    } catch (e) { setReport((e as Error).message); }
    setBusy(false);
  };
  const row = 'flex w-full gap-3 rounded-2xl border border-line bg-paper/50 p-3 text-left transition hover:border-line-2';
  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
      className="fixed inset-0 z-50 flex items-end justify-center bg-[oklch(20%_0.02_255/0.35)] backdrop-blur-sm sm:items-center sm:p-6" onClick={onClose}>
      <motion.div initial={{ y: 40 }} animate={{ y: 0 }} exit={{ y: 40 }} transition={{ type: 'spring', stiffness: 420, damping: 36 }}
        onClick={e => e.stopPropagation()} role="dialog" aria-modal aria-label="Carnet familial"
        className="flex max-h-[88dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-[28px] border border-line bg-surface shadow-float sm:rounded-[28px]">
        <header className="flex items-start justify-between gap-4 px-6 pb-4 pt-6">
          <div>
            <h2 className="font-display text-3xl font-semibold tracking-tight text-ink">Carnet familial</h2>
            <p className="mt-1 text-sm text-muted">{ready ? `${rows.length} note${rows.length > 1 ? 's' : ''}, à lire par toute la famille` : error || 'Chargement…'}</p>
          </div>
          <button onClick={onClose} aria-label="Fermer" className="grid size-11 place-items-center rounded-full text-muted hover:bg-paper-2 hover:text-ink"><X className="size-5" /></button>
        </header>
        <div className="flex-1 space-y-2 overflow-y-auto px-6 pb-4">
          {rows.map(n => {
            const p = api.model.byId.get(n.personne)!;
            return (
              <button key={n.id} onClick={() => open(p.id)} className={row}>
                <Monogram p={p} size={36} />
                <span className="min-w-0">
                  <span className="block text-[14.5px] font-medium text-ink">{p.full}</span>
                  <span className="line-clamp-4 whitespace-pre-line break-words font-display text-[14.5px] leading-snug text-ink-2">{n.texte}</span>
                  <span className="mt-1 flex flex-wrap gap-x-2 text-[12.5px] text-muted"><span>{n.nom}, {dayOf(n.date)}</span><NoteState note={n} /></span>
                </span>
              </button>
            );
          })}
          {ready && !rows.length && (
            <p className="rounded-2xl border border-dashed border-line-2 p-5 text-center text-sm leading-relaxed text-muted">
              Aucune note pour l’instant. Sur une fiche, « Ajouter un souvenir » partage ce que vous savez avec toute la famille.
            </p>
          )}
          {own.length > 0 && (
            <section className="pt-4">
              <h3 className="text-[15px] font-semibold text-ink">Gardées sur cet appareil</h3>
              <p className="mb-2 text-[13px] text-muted">Personne d’autre ne les voit.</p>
              <div className="space-y-2">
                {own.map(r => (
                  <button key={r.id} onClick={() => open(r.id)} className={row}>
                    <span className="min-w-0">
                      <span className="block text-[14.5px] font-medium text-ink">{api.model.byId.get(r.id)!.full}</span>
                      <span className="line-clamp-3 whitespace-pre-line font-display text-[14.5px] leading-snug text-ink-2">{r.note}</span>
                    </span>
                  </button>
                ))}
              </div>
              <button disabled={busy} onClick={() => api.signed(() => void shareAll())} className="mt-3 min-h-11 rounded-full bg-ink px-5 text-sm font-medium text-paper disabled:opacity-40">{busy ? 'Envoi…' : own.length > 1 ? `Partager les ${own.length} notes` : 'Partager cette note'}</button>
            </section>
          )}
        </div>
        <footer className="flex flex-wrap items-center gap-2 border-t border-line px-6 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          {own.length > 0 && <button onClick={exportNotes} className="inline-flex min-h-11 items-center gap-2 rounded-full px-3 text-sm font-medium text-muted hover:text-ink"><Download className="size-4" />Exporter</button>}
          <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-full px-3 text-sm font-medium text-muted focus-within:text-ink hover:text-ink">
            <Upload className="size-4" />Importer un ancien carnet
            <input type="file" accept="application/json,.json" className="sr-only" onChange={async e => { const f = e.target.files?.[0]; if (f) setReport(await importNotes(f)); e.target.value = ''; }} />
          </label>
          {report && <p className="w-full text-[13px] text-muted" role="status">{report}</p>}
        </footer>
      </motion.div>
    </motion.div>
  );
}
