// Carnet personnel : notes gardées dans le navigateur, jamais envoyées ; on peut les exporter et les réimporter.
import type { RawPerson } from './model';

const PREFIX = 'arbre:note:';
let names: Map<number, string> = new Map();
const memo = new Map<number, string>();
const listeners = new Set<() => void>();

export function initNotes(raw: RawPerson[]) {
  names = new Map(raw.map(p => [p.id, p.nom]));
}

export function keyOf(id: number) {
  return PREFIX + id;
}

export function readNote(id: number): string {
  if (memo.has(id)) return memo.get(id)!;
  try { return localStorage.getItem(keyOf(id)) ?? ''; } catch { return ''; }
}

/** Renvoie false si le navigateur refuse le stockage (navigation privée…). */
export function saveNote(id: number, v: string): boolean {
  memo.set(id, v);
  let ok = true;
  try { if (v.trim()) localStorage.setItem(keyOf(id), v); else localStorage.removeItem(keyOf(id)); } catch { ok = false; }
  listeners.forEach(f => f());
  return ok;
}

export function onNotesChange(f: () => void) {
  listeners.add(f);
  const storage = (e: StorageEvent) => { if (e.key?.startsWith(PREFIX)) { memo.clear(); f(); } };
  window.addEventListener('storage', storage);
  return () => { listeners.delete(f); window.removeEventListener('storage', storage); };
}

export function annotated(): { id: number; cle: string; nom: string; note: string }[] {
  return [...names.keys()].map(id => ({ id, cle: keyOf(id), nom: names.get(id)!.replace(/\//g, ''), note: readNote(id) }))
    .filter(r => r.note.trim());
}

export function exportNotes() {
  const fiches = annotated().map(({ cle, nom, note }) => ({ cle, nom, note }));
  const blob = new Blob([JSON.stringify({ version: 1, fiches }, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'Notes-de-famille.json';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}

export async function importNotes(file: File): Promise<string> {
  try {
    const { version, fiches } = JSON.parse(await file.text());
    if (version !== 1 || !Array.isArray(fiches) || !fiches.every((r: { note: unknown; cle: unknown }) => typeof r.note === 'string' && typeof r.cle === 'string')) throw Error();
    let count = 0, miss = 0, ok = true;
    for (const r of fiches as { cle: string; note: string }[]) {
      const id = [...names.keys()].find(i => keyOf(i) === r.cle);
      if (!id) { miss++; continue; }
      const old = readNote(id);
      if (!r.note.trim() || old.includes(r.note)) continue;
      if (!saveNote(id, old ? old + '\n\n' + r.note : r.note)) ok = false;
      count++;
    }
    return `${count} note${count > 1 ? 's' : ''} ajoutée${count > 1 ? 's' : ''}` + (miss ? ` · ${miss} fiche(s) inconnue(s)` : '') + (ok ? '' : ' · mémoire temporaire uniquement');
  } catch {
    return 'Ce fichier ne correspond pas au carnet de famille.';
  }
}
