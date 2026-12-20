// Formulaire de la fiche élève : à la première connexion, puis dans « Mon compte ».
import { useState, type FormEvent, type InputHTMLAttributes } from 'react';
import { VatSearch } from './VatSearch';
import { countries, EMPTY_DETAILS, needsPostcode, needsVat, saveDetails, validVat, type StudentDetails } from './studentDetails';
import { t } from './i18n';

type Props = {
  userId: string;
  email: string;
  initial: Partial<StudentDetails> | null;
  submitLabel: string;
  onSaved: (d: StudentDetails) => void;
};

export function StudentDetailsForm({ userId, email, initial, submitLabel, onSaved }: Props) {
  const [d, setD] = useState<StudentDetails>({ ...EMPTY_DETAILS, ...initial });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    const missing = (Object.keys(EMPTY_DETAILS) as (keyof StudentDetails)[]).some((k) =>
      !d[k].trim() && k !== 'company' && (k !== 'postal_code' || needsPostcode(d.country)) && (k !== 'vat_number' || needsVat(d)));
    if (missing) return setError(t('Remplis toutes les cases.'));
    if (!/^\+?\d[\d .()/-]{5,24}$/.test(d.phone.trim())) return setError(t('Vérifie le numéro de téléphone, par exemple +33 6 12 34 56 78.'));
    if (needsVat(d) && !validVat(d.vat_number)) return setError(t('Vérifie le numéro de TVA, par exemple FR12345678901.'));
    setBusy(true);
    try {
      onSaved(await saveDetails(userId, d));
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const field = (key: keyof StudentDetails, label: string, props: InputHTMLAttributes<HTMLInputElement>) => (
    <label className="field">
      <span>{label}</span>
      <input name={key} required value={d[key]} onChange={(e) => setD({ ...d, [key]: e.target.value })} {...props} />
    </label>
  );

  return (
    <form className="card login-form details-form" onSubmit={submit}>
      {field('first_name', t('Prénom'), { autoComplete: 'given-name', maxLength: 80 })}
      {field('last_name', t('Nom'), { autoComplete: 'family-name', maxLength: 80 })}
      <label className="field wide">
        <span>{t('E-mail')}</span>
        <input type="email" value={email} readOnly />
      </label>
      <label className="field wide">
        <span>{t('Pays')}</span>
        <select name="country" required autoComplete="country" value={d.country} onChange={(e) => setD({ ...d, country: e.target.value })}>
          <option value="" disabled>{t('Choisis ton pays')}</option>
          {countries().map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}
        </select>
      </label>
      <div className="wide">{field('address', t('Adresse'), { autoComplete: 'street-address', maxLength: 200 })}</div>
      {field('postal_code', needsPostcode(d.country) ? t('Code postal') : t('Code postal (facultatif)'), { autoComplete: 'postal-code', maxLength: 12, required: needsPostcode(d.country) })}
      {field('city', t('Ville'), { autoComplete: 'address-level2', maxLength: 100 })}
      <div className="wide">{field('phone', t('Téléphone'), { type: 'tel', autoComplete: 'tel', maxLength: 25, placeholder: '+33 6 12 34 56 78' })}</div>
      <div className="wide">{field('company', t('Société (facultatif)'), { autoComplete: 'organization', maxLength: 120, required: false })}</div>
      {needsVat(d) && <div className="wide">{field('vat_number', t('Numéro de TVA intracommunautaire'), { maxLength: 20, autoCapitalize: 'characters', spellCheck: false, placeholder: 'FR12345678901' })}</div>}
      {needsVat(d) && d.country === 'FR' && <VatSearch name={d.company} onPick={(c) => setD((old) => ({ ...old, company: c.name, vat_number: c.vat }))} />}
      {error && <p className="form-error wide" role="alert">{error}</p>}
      <button className="start wide" disabled={busy}>{busy ? t('Un instant…') : submitLabel}</button>
    </form>
  );
}
