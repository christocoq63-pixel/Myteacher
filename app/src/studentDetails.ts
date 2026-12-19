// Fiche de l'élève (table student_details).
import { authHeaders, supabase } from './auth';
import { currentUi, locale, t } from './i18n';

export type StudentDetails = {
  last_name: string;
  first_name: string;
  address: string;
  postal_code: string;
  city: string;
  country: string; // code ISO à deux lettres
  phone: string;
  company: string; // facultatif
  vat_number: string; // TVA intracommunautaire : demandée à une société de l'Union européenne
};

export const EMPTY_DETAILS: StudentDetails = { last_name: '', first_name: '', address: '', postal_code: '', city: '', country: '', phone: '', company: '', vat_number: '' };

const CODES =
  'AD AE AF AG AI AL AM AO AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GT GU GW GY HK HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG US UY UZ VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW';
export const countryName = (code: string) => new Intl.DisplayNames([currentUi()], { type: 'region' }).of(code) ?? code;
/** Tous les pays, dans la langue de l'interface. */
export function countries(): { code: string; name: string }[] {
  const names = new Intl.DisplayNames([currentUi()], { type: 'region' });
  return CODES.split(' ')
    .map((code) => ({ code, name: names.of(code) ?? code }))
    .sort((a, b) => a.name.localeCompare(b.name, locale()));
}

/** Pays où l'adresse n'a pas de code postal (ou presque jamais). */
const NO_POSTCODE = new Set('AE AG AO AW BF BI BJ BO BS BW BZ CD CF CG CI CK CM CW DJ DM ER FJ GA GD GH GM GQ GY HK KI KM KN KP LY ML MO MR MW NR NU QA RW SB SC SL SR SS ST SY TD TG TK TO TV UG VU YE ZW'.split(' '));
export const needsPostcode = (country: string) => !NO_POSTCODE.has(country);

/** Pays où une société a un numéro de TVA intracommunautaire (Monaco utilise celui de la France). */
const EU = new Set('AT BE BG CY CZ DE DK EE ES FI FR GR HR HU IE IT LT LU LV MC MT NL PL PT RO SE SI SK'.split(' '));
export const needsVat = (d: StudentDetails) => d.company.trim() !== '' && EU.has(d.country);
const cleanVat = (v: string) => v.toUpperCase().replace(/[\s.-]/g, '');
// Le préfixe est celui du pays, sauf la Grèce (EL).
export const validVat = (v: string) => /^(AT|BE|BG|CY|CZ|DE|DK|EE|EL|ES|FI|FR|HR|HU|IE|IT|LT|LU|LV|MT|NL|PL|PT|RO|SE|SI|SK)[0-9A-Z+*]{2,12}$/.test(cleanVat(v));

export type FoundCompany = { name: string; city: string; siren: string; vat: string };
async function askCompany<T>(body: Record<string, string>): Promise<T> {
  const res = await fetch('/api/company', { method: 'POST', headers: { 'Content-Type': 'application/json', ...(await authHeaders()) }, body: JSON.stringify(body) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(t(data.error || 'Recherche indisponible pour le moment. Tu peux écrire le numéro toi-même.'));
  return data as T;
}
/** Sociétés françaises qui portent ce nom, avec leur numéro de TVA (voir server/company.ts). */
export const searchCompanies = async (name: string) => (await askCompany<{ results: FoundCompany[] }>({ name })).results;
/** true : actif dans le registre européen ; false : inconnu ; null : le registre ne répond pas. */
export const checkVat = async (vat: string) => (await askCompany<{ valid: boolean | null }>({ vat })).valid;

const COLUMNS = 'last_name, first_name, address, postal_code, city, country, phone, company, vat_number';

/** La fiche, null si elle n'est pas encore remplie, undefined si on ne peut pas le savoir (on ne bloque pas l'élève). */
export async function loadDetails(userId: string): Promise<StudentDetails | null | undefined> {
  if (!supabase) return undefined;
  const { data, error } = await supabase.from('student_details').select(COLUMNS).eq('user_id', userId).maybeSingle();
  if (error) {
    console.warn('Fiche illisible', error.message);
    return undefined;
  }
  return data as StudentDetails | null;
}

export async function saveDetails(userId: string, d: StudentDetails): Promise<StudentDetails> {
  if (!supabase) throw new Error('Supabase non configuré');
  const row = Object.fromEntries(Object.entries(d).map(([k, v]) => [k, v.trim()])) as StudentDetails;
  row.vat_number = needsVat(row) ? cleanVat(row.vat_number) : ''; // plus de société : plus de numéro
  const { error } = await supabase.from('student_details').upsert({ user_id: userId, ...row, updated_at: new Date().toISOString() }, { onConflict: 'user_id' });
  if (error) {
    console.warn('Fiche non enregistrée', error.message);
    throw new Error(error.message.includes('phone') ? t('Vérifie le numéro de téléphone.') : t('La fiche n’a pas pu être enregistrée. Réessaie dans un instant.'));
  }
  return row;
}
