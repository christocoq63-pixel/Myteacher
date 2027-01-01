// Abonnement de l'élève (voir server/billing.ts). Le paiement se fait sur la page sécurisée de Stripe.
import { authHeaders } from './auth';
import { currentUi, locale, t } from './i18n';

export type Offer = { id: 'month' | 'year'; amount: number; currency: string };
export type Subscription = { offer: Offer['id']; status: string; until: string; ending: boolean };
/** closed : la vente n'est pas ouverte dans le pays de la fiche. */
export type Billing = { offers: Offer[]; subscription: Subscription | null; closed: boolean };

async function call<T>(path: string, body?: Record<string, unknown>): Promise<T> {
  const res = await fetch(`/api/billing${path}`, {
    method: body ? 'POST' : 'GET',
    headers: { ...(await authHeaders()), 'Content-Type': 'application/json' },
    ...(body && { body: JSON.stringify({ ...body, ui: currentUi() }) }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(t(data.error || 'Paiement indisponible pour le moment, réessaie dans un instant.'));
  return data as T;
}

export const loadBilling = () => call<Billing>('');
export const syncBilling = () => call<{ subscription: Subscription | null }>('/sync', {});
/** Ouvre la page de paiement, ou la page « gérer mon abonnement », de Stripe. */
export async function openStripe(page: 'checkout' | 'portal', body: Record<string, unknown> = {}): Promise<void> {
  const { url } = await call<{ url: string }>(`/${page}`, body);
  window.location.assign(url);
}

export const price = (cents: number, currency: string) =>
  new Intl.NumberFormat(locale(), { style: 'currency', currency, ...(cents % 100 === 0 && { maximumFractionDigits: 0 }) }).format(cents / 100);

/** Retour de Stripe : « ?abonnement=ok », lu une fois puis retiré de l'adresse. */
export const stripeReturn = new URLSearchParams(window.location.search).get('abonnement');
if (stripeReturn) window.history.replaceState(null, '', window.location.pathname);
