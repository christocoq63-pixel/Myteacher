// Appels aux routes d'administration (refusés par le serveur aux non-administrateurs).
import { authHeaders } from './auth';

export async function adminCall<T>(route: 'skills' | 'memory' | 'students' | 'settings', body: unknown): Promise<T> {
  const res = await fetch(`/api/admin/${route}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(await authHeaders()) },
    body: JSON.stringify(body),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
  return data as T;
}
