/** Demandes au carnet et aux comptes : une erreur porte toujours une phrase à montrer. */
export class ApiError extends Error {
  status: number;
  constructor(message: string, status = 0) { super(message); this.status = status; }
}

export async function call<T>(url: string, init?: RequestInit): Promise<T> {
  let r: Response;
  try { r = await fetch(url, { cache: 'no-store', ...init }); } catch { throw new ApiError('Pas de connexion : réessayez dans un instant.'); }
  const body = await r.json().catch(() => null);
  if (!r.ok || !body) throw new ApiError(body?.erreur ?? (r.status === 401 ? 'Session terminée : rechargez la page.' : 'Le carnet ne répond pas. Réessayez dans un instant.'), r.status);
  return body;
}
export const json = (method: string, body: object): RequestInit => ({ method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
