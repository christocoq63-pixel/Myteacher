// S'abonner (au mois ou à l'année), ou gérer son abonnement.
import { useState } from 'react';
import type { Usage } from './auth';
import { type Billing, openStripe, price } from './billing';
import { locale, rich, t } from './i18n';

type Props = { billing: Billing; usage: Usage | null; onBack: () => void };

const longDate = (iso: string) => new Date(iso).toLocaleDateString(locale(), { day: 'numeric', month: 'long', year: 'numeric' });

export function SubscribeScreen({ billing, usage, onBack }: Props) {
  const { offers, subscription } = billing;
  const month = offers.find((o) => o.id === 'month');
  const year = offers.find((o) => o.id === 'year');
  const [chosen, setChosen] = useState(offers[0]?.id);
  const [accept, setAccept] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const offer = offers.find((o) => o.id === chosen);
  const saved = month && year && month.currency === year.currency ? month.amount * 12 - year.amount : 0;

  const go = async (page: 'checkout' | 'portal') => {
    setBusy(true);
    setError(null);
    try {
      await openStripe(page, page === 'checkout' ? { offer: chosen, accept } : {});
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };

  return (
    <main className="setup subscribe">
      <header className="account"><button className="ghost" onClick={onBack}>{t('← Retour')}</button></header>
      {subscription ? (
        <>
          <h1>{t('Mon abonnement')}</h1>
          {subscription.status === 'past_due' && <div className="card warn">{t('Ton dernier paiement a été refusé. Change de carte pour garder tes cours.')}</div>}
          <p className="lead">{subscription.offer === 'year' ? t('Abonnement à l’année') : t('Abonnement au mois')}</p>
          <p>
            {subscription.ending
              ? rich('Il s’arrête le **{date}**. Tu gardes tes cours jusque-là.', { date: longDate(subscription.until) })
              : rich('Prochain paiement le **{date}**.', { date: longDate(subscription.until) })}
          </p>
          {error && <p className="form-error" role="alert">{error}</p>}
          <button className="start" disabled={busy} onClick={() => void go('portal')}>{busy ? t('Un instant…') : t('Gérer mon abonnement')}</button>
          <p className="muted">{t('Carte bancaire, factures et résiliation, sur la page sécurisée de Stripe.')}</p>
        </>
      ) : (
        <form onSubmit={(e) => { e.preventDefault(); void go('checkout'); }}>
          <h1>{t('Continue avec ton prof')}</h1>
          <p className="lead">{t('900 minutes de cours par mois, soit 30 minutes par jour.')}</p>
          <ul className="perks">
            <li>{t('Ton prof se souvient de toi et de tes progrès')}</li>
            <li>{t('Vocabulaire, exercices, lecture et traducteur compris')}</li>
            <li>{t('Tu arrêtes quand tu veux, depuis ton compte')}</li>
          </ul>
          <fieldset className="offers">
            <legend>{t('Choisis ta formule')}</legend>
            {offers.map((o) => (
              <label key={o.id} className={o.id === chosen ? 'on' : ''}>
                <input type="radio" name="offer" value={o.id} checked={o.id === chosen} onChange={() => setChosen(o.id)} />
                <span>
                  <b>{o.id === 'year' ? t('À l’année') : t('Au mois')}</b>
                  {o.id === 'month' ? <small>{t('Sans engagement')}</small> : saved > 0 && <small>{t('Tu économises {prix} par an', { prix: price(saved, o.currency) })}</small>}
                </span>
                <span className="amount"><b>{price(o.amount, o.currency)}</b><small>{o.id === 'year' ? t('par an') : t('par mois')}</small></span>
              </label>
            ))}
          </fieldset>
          {usage?.plan === 'trial' && usage.status === 'active' && (
            <p className="muted">{rich('Ton essai gratuit court jusqu’au **{date}**. Si tu t’abonnes avant, l’abonnement démarre tout de suite.', { date: longDate(usage.period_end) })}</p>
          )}
          <label className="accept">
            <input type="checkbox" name="accept" required checked={accept} onChange={(e) => setAccept(e.target.checked)} />
            <span>
              {t('J’accepte les conditions de vente et je demande à commencer tout de suite. Je garde mon droit de rétractation pendant 14 jours.')}{' '}
              <a href="/conditions" target="_blank" rel="noreferrer">{t('Lire les conditions')}</a>
            </span>
          </label>
          {offer && (
            <p className="muted">
              {offer.id === 'year'
                ? t('{prix} aujourd’hui, puis chaque année jusqu’à ce que tu arrêtes.', { prix: price(offer.amount, offer.currency) })
                : t('{prix} aujourd’hui, puis chaque mois jusqu’à ce que tu arrêtes.', { prix: price(offer.amount, offer.currency) })}
            </p>
          )}
          {error && <p className="form-error" role="alert">{error}</p>}
          <button className="start" disabled={busy || !offer}>{busy ? t('Un instant…') : t('S’abonner et payer')}</button>
          <p className="muted">{t('Paiement sécurisé par Stripe. MyTeacher ne voit jamais ta carte.')}</p>
        </form>
      )}
    </main>
  );
}
