import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { Camera, Check, Clock, Pencil, Trash2, X } from 'lucide-react';
import type { AppApi } from '../App';
import { keeper } from '../lib/identity';
import { carnet, photoUrl, preparePhoto, type Crop, type FamilyNote, type FamilyPhoto } from '../lib/carnet';
import { deName } from '../lib/kinship';
import { onNotesChange, readNote, saveNote } from '../lib/notes';
import { SectionTitle } from './ui';

const useCarnet = () => useSyncExternalStore(carnet.subscribe, carnet.state);
export const dayOf = (iso: string) => new Date(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
export const field = 'w-full rounded-2xl border border-line bg-paper/60 px-4 py-3 text-[16px] text-ink outline-none transition placeholder:text-muted focus:border-line-2 focus:bg-surface';
export const primary = 'inline-flex min-h-11 items-center gap-2 rounded-full bg-ink px-5 text-sm font-medium text-paper transition active:scale-95 disabled:opacity-40';
export const quiet = 'inline-flex min-h-11 items-center gap-1.5 rounded-full px-3 text-[13px] font-medium text-muted transition hover:bg-paper-2 hover:text-ink';

const SignedAs = ({ api }: { api: AppApi }) => (api.account ? <p className="text-[13px] text-muted">Signé {api.account.nom}</p> : null);

/** Lance une action, garde son message d'erreur et empêche le double envoi. */
export function useTask() {
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  const run = async (job: () => Promise<unknown>) => {
    if (busy) return;
    setBusy(true); setError('');
    try { await job(); } catch (e) { setError((e as Error).message); }
    setBusy(false);
  };
  return { busy, error, run };
}
export const Problem = ({ text }: { text: string }) => (text ? <p role="alert" className="mt-2 text-[13px] text-wine">{text}</p> : null);

export function NoteState({ note }: { note: FamilyNote }) {
  return note.etat === 'reportee' ? <span className="inline-flex items-center gap-1 text-gold"><Check className="size-3.5" />Reportée dans la fiche</span> : null;
}

export function FamilyNotes({ api, id }: { api: AppApi; id: number }) {
  const s = useCarnet();
  const own = useSyncExternalStore(onNotesChange, () => readNote(id));
  const [draft, setDraft] = useState<string | null>(null);
  const { busy, error, run } = useTask();
  const notes = carnet.notesOf(id);
  return (
    <section>
      <SectionTitle count={notes.length || undefined}>Notes de la famille</SectionTitle>
      <div className="space-y-2.5">
        {notes.map(n => <Note key={n.id} note={n} />)}
        {own.trim() && (
          <div className="rounded-2xl border border-dashed border-line-2 px-4 py-3">
            <p className="whitespace-pre-line font-display text-[15.5px] leading-relaxed text-ink">{own}</p>
            <p className="mt-2 text-[13px] text-muted">Gardée sur cet appareil : personne d’autre ne la voit.</p>
            <button disabled={busy} onClick={() => api.signed(() => void run(async () => { await carnet.addNote(id, own); saveNote(id, ''); }))} className={quiet + ' -ml-3'}>Partager avec la famille</button>
          </div>
        )}
      </div>
      {draft == null ? (
        <button onClick={() => api.signed(() => setDraft(''))} className="mt-2.5 min-h-12 w-full rounded-2xl border border-dashed border-line-2 px-4 py-3 text-left text-sm text-muted transition hover:border-ink-2 hover:text-ink">
          + Ajouter un souvenir, une date, une correction…
        </button>
      ) : (
        <form className="mt-2.5 space-y-2.5" onSubmit={e => { e.preventDefault(); api.signed(() => void run(async () => { await carnet.addNote(id, draft); setDraft(null); })); }}>
          <textarea autoFocus value={draft} maxLength={4000} rows={4} onChange={e => setDraft(e.target.value)} aria-label="Votre note"
            placeholder="Un souvenir, une date, un lieu, une correction…" className={field + ' resize-y font-display leading-relaxed'} />
          <SignedAs api={api} />
          <div className="flex flex-wrap items-center gap-1">
            <button disabled={busy || !draft.trim()} className={primary}>{busy ? 'Envoi…' : 'Publier la note'}</button>
            <button type="button" onClick={() => setDraft(null)} className={quiet}>Annuler</button>
          </div>
        </form>
      )}
      <Problem text={error || (s.ready ? '' : s.error)} />
      {draft != null && <p className="mt-2 text-[12.5px] text-muted">Toute la famille pourra la lire.</p>}
    </section>
  );
}

function Note({ note }: { note: FamilyNote }) {
  const [draft, setDraft] = useState<string | null>(null), [sure, setSure] = useState(false);
  const { busy, error, run } = useTask();
  return (
    <article className="rounded-2xl border border-line bg-paper/50 px-4 py-3">
      {draft == null ? <p className="whitespace-pre-line break-words font-display text-[15.5px] leading-relaxed text-ink">{note.texte}</p>
        : <textarea autoFocus value={draft} maxLength={4000} rows={4} onChange={e => setDraft(e.target.value)} aria-label="Corriger la note" className={field + ' resize-y font-display leading-relaxed'} />}
      <p className="mt-2 flex flex-wrap gap-x-2 text-[12.5px] text-muted">
        <span className="font-medium text-ink-2">{note.nom}</span><span>{dayOf(note.date)}{note.modifiee ? ', corrigée depuis' : ''}</span><NoteState note={note} />
      </p>
      {carnet.mine(note) && (
        <div className="-mb-1.5 -ml-3 mt-1 flex flex-wrap">
          {draft != null ? <>
            <button disabled={busy || !draft.trim()} onClick={() => run(async () => { await carnet.editNote(note.id, draft); setDraft(null); })} className={quiet}>Enregistrer</button>
            <button onClick={() => setDraft(null)} className={quiet}>Annuler</button>
          </> : sure ? <>
            <button disabled={busy} onClick={() => run(() => carnet.removeNote(note.id))} className={quiet + ' !text-wine'}>Oui, supprimer</button>
            <button onClick={() => setSure(false)} className={quiet}>Garder</button>
          </> : <>
            <button onClick={() => setDraft(note.texte)} className={quiet}><Pencil className="size-3.5" />Corriger</button>
            <button onClick={() => setSure(true)} className={quiet}><Trash2 className="size-3.5" />Supprimer</button>
          </>}
        </div>
      )}
      <Problem text={error} />
    </article>
  );
}

export function FamilyPhotos({ api, id, onOpen }: { api: AppApi; id: number; onOpen: (p: FamilyPhoto) => void }) {
  useCarnet();
  const [adding, setAdding] = useState(false), [thanks, setThanks] = useState(false);
  const { busy, error, run } = useTask();
  const all = carnet.photosOf(id), shown = all.filter(p => p.statut === 'publiee'), waiting = all.filter(p => p.statut === 'attente');
  const short = api.model.byId.get(id)!.short;
  return (
    <section>
      <SectionTitle count={shown.length || undefined}>Photos</SectionTitle>
      {shown.length > 0 && (
        <div className="no-scrollbar -mx-5 mb-3 flex snap-x scroll-px-5 gap-3 overflow-x-auto px-5 pb-2 lg:-mx-7 lg:scroll-px-7 lg:px-7">
          {shown.map(p => (
            <button key={p.id} onClick={() => onOpen(p)} className="shrink-0 snap-start text-left">
              <img src={photoUrl(p.id)} alt={p.legende || 'Photo ' + deName(short)} loading="lazy" className="h-48 max-w-[270px] rounded-2xl border border-line bg-paper-2 object-cover shadow-card" />
              <span className="mt-1.5 block max-w-[270px] text-[12.5px] leading-snug text-ink-2">{p.legende || 'Photo ' + deName(short)}<span className="block text-muted">Envoyée par {p.nom}</span></span>
            </button>
          ))}
        </div>
      )}
      {waiting.map(p => (
        <p key={p.id} className="mb-2.5 flex min-h-12 items-center gap-2.5 rounded-2xl bg-paper-2/70 px-4 text-[13.5px] text-ink-2">
          <Clock className="size-4 shrink-0 text-gold" /><span className="flex-1 py-2.5">Photo envoyée par {p.nom}, en attente de l’accord de {keeper(api.model)}</span>
          {carnet.mine(p) && <button disabled={busy} onClick={() => run(() => carnet.removePhoto(p.id))} className={quiet}>Retirer</button>}
        </p>
      ))}
      <button onClick={() => api.signed(() => { setAdding(true); setThanks(false); })} className="flex min-h-12 w-full items-center gap-2.5 rounded-2xl border border-dashed border-line-2 px-4 py-3 text-left text-sm text-muted transition hover:border-ink-2 hover:text-ink">
        <Camera className="size-4" />Ajouter une photo {deName(short)}
      </button>
      {thanks && <p role="status" className="mt-2 text-[13px] text-ink-2">Merci ! {keeper(api.model)} la verra avant qu’elle apparaisse sur le site.</p>}
      <Problem text={error} />
      {adding && <PhotoComposer api={api} id={id} onClose={sent => { setAdding(false); setThanks(sent); }} />}
    </section>
  );
}

/** Fenêtre au-dessus de tout ; Échap la ferme sans fermer la fiche. */
export function Dialog({ label, onClose, children, dark = false }: { label: string; onClose: () => void; children: React.ReactNode; dark?: boolean }) {
  const box = useRef<HTMLDivElement>(null), close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    if (!box.current?.contains(before)) box.current?.focus(); // un champ autoFocus garde le curseur
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopImmediatePropagation(); close.current(); } };
    window.addEventListener('keydown', key, true);
    return () => { window.removeEventListener('keydown', key, true); before?.focus(); };
  }, []);
  return createPortal(
    <div ref={box} tabIndex={-1} role="dialog" aria-modal aria-label={label} onClick={onClose}
      className={`fixed inset-0 z-50 flex justify-center outline-none backdrop-blur-sm ${dark ? 'items-center bg-black/80 p-4' : 'items-end bg-[oklch(20%_0.02_255/0.45)] sm:items-center sm:p-6'}`}>
      {children}
    </div>, document.body);
}

export function PhotoViewer({ photo, onClose }: { photo: FamilyPhoto; onClose: () => void }) {
  return (
    <Dialog label={photo.legende || 'Photo'} onClose={onClose} dark>
      <figure onClick={e => e.stopPropagation()} className="flex max-h-full flex-col items-center">
        <img src={photoUrl(photo.id)} alt={photo.legende} className="max-h-[82dvh] max-w-full rounded-2xl object-contain" />
        <figcaption className="mt-3 text-center text-sm text-white/85">{photo.legende}<span className="block text-white/60">Envoyée par {photo.nom}</span></figcaption>
      </figure>
      <button onClick={onClose} aria-label="Fermer" className="absolute right-3 top-[max(12px,env(safe-area-inset-top))] grid size-11 place-items-center rounded-full bg-white/15 text-white"><X className="size-5" /></button>
    </Dialog>
  );
}

const clamp = (v: number) => Math.min(1, Math.max(0, v));

function PhotoComposer({ api, id, onClose }: { api: AppApi; id: number; onClose: (sent: boolean) => void }) {
  const p = api.model.byId.get(id)!;
  const [src, setSrc] = useState(''), [img, setImg] = useState<HTMLImageElement | null>(null);
  const [crop, setCrop] = useState<Crop>({ x: 0.5, y: 0.3, zoom: 1 }), [caption, setCaption] = useState(''), [bad, setBad] = useState('');
  const { busy, error, run } = useTask();
  const from = useRef<{ x: number; y: number; crop: Crop } | null>(null);
  useEffect(() => () => { if (src) URL.revokeObjectURL(src); }, [src]);
  const pick = (f?: File) => { if (!f) return; setBad(''); setImg(null); setCrop({ x: 0.5, y: 0.3, zoom: 1 }); setSrc(URL.createObjectURL(f)); };

  const BOX = 240, w = img?.naturalWidth ?? 1, h = img?.naturalHeight ?? 1, k = (BOX * crop.zoom) / Math.min(w, h);
  const spare = { x: w * k - BOX, y: h * k - BOX };
  return (
    <Dialog label={'Ajouter une photo ' + deName(p.full)} onClose={() => { if (!busy) onClose(false); }}>
      <form onClick={e => e.stopPropagation()} onSubmit={e => { e.preventDefault(); void run(async () => { await carnet.sendPhoto(id, { ...await preparePhoto(img!, crop), legende: caption }); onClose(true); }); }}
        className="max-h-[92dvh] w-full max-w-md overflow-y-auto rounded-t-[28px] border border-line bg-surface p-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] shadow-float sm:rounded-[28px]">
        <div className="flex items-start justify-between gap-3">
          <h2 className="font-display text-2xl font-semibold leading-tight tracking-tight text-ink">Une photo {deName(p.short)}</h2>
          <button type="button" onClick={() => onClose(false)} disabled={busy} aria-label="Fermer" className="-mr-2 -mt-1 grid size-11 place-items-center rounded-full text-muted hover:bg-paper-2 hover:text-ink"><X className="size-5" /></button>
        </div>
        {src && !bad && (
          <div className="mt-4 text-center">
            <div className="relative mx-auto touch-none cursor-grab select-none overflow-hidden rounded-full border border-line bg-paper-2 active:cursor-grabbing" style={{ width: BOX, height: BOX }}
              onPointerDown={e => { e.currentTarget.setPointerCapture(e.pointerId); from.current = { x: e.clientX, y: e.clientY, crop }; }}
              onPointerMove={e => {
                const f = from.current;
                if (f) setCrop({ ...f.crop, x: spare.x > 1 ? clamp(f.crop.x - (e.clientX - f.x) / spare.x) : 0.5, y: spare.y > 1 ? clamp(f.crop.y - (e.clientY - f.y) / spare.y) : 0.5 });
              }}
              onPointerUp={() => { from.current = null; }} onPointerCancel={() => { from.current = null; }}>
              <img src={src} alt="" draggable={false} onLoad={e => setImg(e.currentTarget)} onError={() => { setImg(null); setBad('Cette photo ne peut pas être lue. Essayez en JPEG ou PNG.'); }}
                className="absolute max-w-none" style={img ? { width: w * k, height: h * k, left: -spare.x * crop.x, top: -spare.y * crop.y } : { opacity: 0 }} />
            </div>
            <p className="mt-2 text-[13px] text-muted">Glissez pour placer le visage dans le rond.</p>
            <input type="range" min={1} max={6} step={0.05} value={crop.zoom} onChange={e => setCrop({ ...crop, zoom: +e.target.value })} aria-label="Zoom sur le visage" className="mt-1 h-11 w-60 accent-[var(--gold)]" />
          </div>
        )}
        <label className={`mt-4 flex min-h-12 cursor-pointer items-center justify-center gap-2 rounded-2xl border border-dashed border-line-2 px-4 py-3 text-sm font-medium text-ink-2 transition focus-within:border-ink-2 hover:border-ink-2 hover:text-ink`}>
          <Camera className="size-4" />{src ? 'Choisir une autre photo' : 'Choisir ou prendre une photo'}
          <input type="file" accept="image/*" className="sr-only" onChange={e => { pick(e.target.files?.[0]); e.target.value = ''; }} />
        </label>
        <Problem text={bad} />
        {img && !bad && (
          <div className="mt-4 space-y-2.5">
            <input value={caption} maxLength={200} onChange={e => setCaption(e.target.value)} aria-label="Légende" placeholder="Date, lieu, occasion (facultatif)" className={field} />
            <SignedAs api={api} />
            <button disabled={busy} className={primary + ' w-full justify-center'}>{busy ? 'Envoi…' : 'Envoyer la photo'}</button>
            <p className="text-center text-[12.5px] text-muted">{keeper(api.model)} la verra avant qu’elle apparaisse sur le site.</p>
          </div>
        )}
        <Problem text={error} />
      </form>
    </Dialog>
  );
}
