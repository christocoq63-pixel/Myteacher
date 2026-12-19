// Fiche élève : retrouver le numéro de TVA d'une société française avec son nom.
import { useState } from 'react';
import { checkVat, searchCompanies, type FoundCompany } from './studentDetails';
import { t } from './i18n';

export function VatSearch({ name, onPick }: { name: string; onPick: (c: FoundCompany) => void }) {
  const [busy, setBusy] = useState(false);
  const [found, setFound] = useState<FoundCompany[] | null>(null);
  const [note, setNote] = useState<string | null>(null);

  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    setNote(null);
    try {
      await work();
    } catch (e) {
      setNote((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const search = () => run(async () => {
    setFound(null);
    const list = await searchCompanies(name);
    setFound(list);
    if (list.length === 0) setNote(t('Aucune société trouvée avec ce nom. Essaie le nom officiel ou le SIREN.'));
  });
  const pick = (c: FoundCompany) => run(async () => {
    onPick(c);
    setFound(null);
    const valid = await checkVat(c.vat);
    setNote(
      valid ? t('✓ Numéro actif dans le registre européen.')
        : valid === false ? t('Ce numéro n’est pas actif dans le registre européen. Vérifie-le sur une de tes factures.')
          : t('Le registre européen ne répond pas. Vérifie le numéro sur une de tes factures.'),
    );
  });

  return (
    <div className="vat-search wide">
      <button type="button" className="secondary" disabled={busy} onClick={() => void search()}>{busy ? t('Recherche…') : t('Chercher mon numéro avec le nom')}</button>
      {found && found.length > 0 && (
        <>
          <p className="muted">{t('Choisis ta société :')}</p>
          <ul>
            {found.map((c) => (
              <li key={c.siren}><button type="button" disabled={busy} onClick={() => void pick(c)}><b>{c.name}</b><span className="muted">{c.city} · SIREN {c.siren}</span></button></li>
            ))}
          </ul>
        </>
      )}
      {note && <p className="muted" role="status">{note}</p>}
    </div>
  );
}
