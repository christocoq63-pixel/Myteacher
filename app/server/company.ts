// Numéro de TVA d'une société, retrouvé avec son nom (fiche de l'élève).
//
//   POST /api/company { name } → { results: [{ name, city, siren, vat }] } sociétés françaises en activité
//   POST /api/company { vat }  → { valid: true | false | null } registre européen VIES (null : il ne répond pas)
//
// Seule la France a un registre public et gratuit où chercher par nom ; son numéro de TVA se calcule
// avec le SIREN. Toutes les sociétés n'ont pas de TVA : VIES dit si le numéro est vraiment actif.

import { type AccessEnv, verifyUser } from './access.ts';

type Result = { status: number; body: unknown };

/** Clé de contrôle officielle : (12 + 3 × (SIREN mod 97)) mod 97. */
export const frenchVat = (siren: string) => `FR${String((12 + 3 * (Number(siren) % 97)) % 97).padStart(2, '0')}${siren}`;

async function search(name: string) {
  const query = new URLSearchParams({ q: name, per_page: '5', etat_administratif: 'A', minimal: 'true', include: 'siege' });
  const res = await fetch(`https://recherche-entreprises.api.gouv.fr/search?${query}`, { signal: AbortSignal.timeout(8000) });
  if (!res.ok) throw new Error(`recherche-entreprises HTTP ${res.status}`);
  type Found = { siren: string; nom_complet?: string; nom_raison_sociale?: string | null; siege?: { code_postal?: string | null; libelle_commune?: string | null } };
  const { results = [] } = (await res.json()) as { results?: Found[] };
  return results.filter((r) => /^\d{9}$/.test(r.siren)).map((r) => ({
    name: (r.nom_raison_sociale || r.nom_complet || '').slice(0, 120),
    city: [r.siege?.code_postal, r.siege?.libelle_commune].filter(Boolean).join(' '),
    siren: r.siren,
    vat: frenchVat(r.siren),
  }));
}

async function isActive(vat: string): Promise<boolean | null> {
  try {
    const res = await fetch(`https://ec.europa.eu/taxation_customs/vies/rest-api/ms/${vat.slice(0, 2)}/vat/${encodeURIComponent(vat.slice(2))}`, { signal: AbortSignal.timeout(8000) });
    const data = (await res.json()) as { isValid?: boolean; userError?: string };
    if (data.isValid) return true;
    return data.userError === 'INVALID' ? false : null; // autre code : registre du pays indisponible
  } catch {
    return null;
  }
}

export async function company(cfg: AccessEnv, auth: string | undefined, body: Record<string, unknown>): Promise<Result> {
  if (!(await verifyUser(cfg, auth))) return { status: 401, body: { error: 'Connecte-toi pour continuer.' } };
  if (typeof body.vat === 'string' && /^[A-Z]{2}[0-9A-Z+*]{2,12}$/.test(body.vat)) return { status: 200, body: { valid: await isActive(body.vat) } };
  const name = typeof body.name === 'string' ? body.name.trim().slice(0, 120) : '';
  if (name.length < 3) return { status: 400, body: { error: 'Écris au moins 3 lettres du nom.' } };
  return { status: 200, body: { results: await search(name) } };
}
