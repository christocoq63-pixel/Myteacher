// Abonnement payé par Stripe : au mois ou à l'année, 900 minutes de cours par mois.
//
//   GET  /api/billing           → { offers, subscription, closed } (offers vide : vente pas encore ouverte,
//                                 ou fermée dans le pays de l'élève si closed est vrai)
//   POST /api/billing/checkout  { offer: 'month' | 'year', accept: true, ui } → { url } page de paiement Stripe
//   POST /api/billing/portal    { ui } → { url } carte, factures, résiliation (page Stripe)
//   POST /api/billing/sync      → relit l'abonnement chez Stripe (retour de paiement)
//   POST /api/billing/webhook   appelé par Stripe à chaque changement (signature vérifiée)
//
// Stripe fait foi : à chaque événement on relit l'abonnement, puis on écrit les droits. L'ordre des
// événements et les doublons n'ont donc pas d'importance. Aucun numéro de carte ne passe par ici.

import Stripe from 'stripe';
import legal from '../../shared/legal.json' with { type: 'json' };
import { type AccessEnv, verifyUser } from './access.ts';

export const OFFER_KEYS = { month: 'myteacher_month', year: 'myteacher_year' } as const; // « lookup keys » des prix
type Offer = keyof typeof OFFER_KEYS;
export const MONTHLY_MINUTES = 900;
/** Paiement refusé : l'élève garde ses cours quelques jours, le temps de changer de carte. */
const GRACE_DAYS = 3;

/** Pays où l'abonnement est en vente : Union européenne, Monaco et départements français d'outre-mer (qui ont leur
 *  propre code). Ailleurs, l'essai reste ouvert, mais la TVA n'est pas prévue. Un abonnement déjà pris continue. */
const SALE_COUNTRIES = new Set('AT BE BG CY CZ DE DK EE ES FI FR GR HR HU IE IT LT LU LV MC MT NL PL PT RO SE SI SK GF GP MQ RE YT'.split(' '));

export type BillingEnv = { secretKey: string; webhookSecret: string; appUrl: string };
export type BillingResult = { status: number; body: unknown };

/** La vente ouvre quand Stripe est réglé ET que les mentions obligatoires du vendeur sont remplies. */
export const legalReady = () => {
  const { vat, phone, ...required } = legal.seller; // TVA et téléphone : selon l'entreprise
  return Object.values(required).every(Boolean) && Object.values(legal.mediator).every(Boolean);
};

export function billingEnvFrom(env: Record<string, string | undefined>): BillingEnv | null {
  const { STRIPE_SECRET_KEY: secretKey, STRIPE_WEBHOOK_SECRET: webhookSecret, DOMAIN } = env;
  if (!secretKey || !webhookSecret) return null;
  return { secretKey, webhookSecret, appUrl: DOMAIN ? `https://${DOMAIN}` : 'http://localhost:5173' };
}

// fetch : un seul client HTTP dans tout le serveur.
const stripeFor = (key: string) => new Stripe(key, { httpClient: Stripe.createFetchHttpClient(), maxNetworkRetries: 2, timeout: 15_000 });

function rest(cfg: AccessEnv, path: string, init: RequestInit = {}) {
  return fetch(`${cfg.supabaseUrl}/rest/v1/${path}`, {
    ...init,
    headers: {
      apikey: cfg.serviceKey, Authorization: `Bearer ${cfg.serviceKey}`, 'Content-Type': 'application/json',
      ...(init.headers as Record<string, string> | undefined),
    },
  });
}

async function rows<T>(res: Response, what: string): Promise<T[]> {
  if (!res.ok) throw new Error(`${what} HTTP ${res.status}`);
  return (await res.json()) as T[];
}

const customerOf = async (cfg: AccessEnv, userId: string) =>
  (await rows<{ stripe_customer_id: string }>(await rest(cfg, `billing_customers?user_id=eq.${userId}&select=stripe_customer_id`), 'billing_customers'))[0]?.stripe_customer_id;

/** Client Stripe de l'élève, créé au premier paiement. Un seul par élève, même avec deux onglets. */
async function ensureCustomer(cfg: AccessEnv, stripe: Stripe, userId: string): Promise<string> {
  const known = await customerOf(cfg, userId);
  if (known) return known;
  const res = await fetch(`${cfg.supabaseUrl}/auth/v1/admin/users/${userId}`, { headers: { apikey: cfg.serviceKey, Authorization: `Bearer ${cfg.serviceKey}` } });
  if (!res.ok) throw new Error(`compte HTTP ${res.status}`);
  const { email } = (await res.json()) as { email?: string };
  const customer = await stripe.customers.create({ email, metadata: { user_id: userId } }, { idempotencyKey: `customer-${userId}` });
  const saved = await rest(cfg, 'billing_customers?on_conflict=user_id', {
    method: 'POST', headers: { Prefer: 'resolution=ignore-duplicates,return=minimal' },
    body: JSON.stringify({ user_id: userId, stripe_customer_id: customer.id }),
  });
  if (!saved.ok) throw new Error(`billing_customers HTTP ${saved.status}`);
  return (await customerOf(cfg, userId)) ?? customer.id;
}

/** Nom, adresse, société et TVA de la fiche sur les factures. Un échec n'empêche pas de payer. */
async function syncCustomer(cfg: AccessEnv, stripe: Stripe, userId: string, customer: string): Promise<void> {
  try {
    type Details = { first_name: string; last_name: string; address: string; postal_code: string; city: string; country: string; phone: string; company: string; vat_number: string };
    const [d] = await rows<Details>(await rest(cfg, `student_details?user_id=eq.${userId}&select=first_name,last_name,address,postal_code,city,country,phone,company,vat_number`), 'student_details');
    if (!d) return;
    await stripe.customers.update(customer, {
      name: d.company || `${d.first_name} ${d.last_name}`, phone: d.phone,
      address: { line1: d.address, postal_code: d.postal_code, city: d.city, country: d.country },
    });
    const { data } = await stripe.customers.listTaxIds(customer, { limit: 20 });
    if (d.vat_number && !data.some((x) => x.value === d.vat_number)) await stripe.customers.createTaxId(customer, { type: 'eu_vat', value: d.vat_number });
    for (const old of data) if (old.type === 'eu_vat' && old.value !== d.vat_number) await stripe.customers.deleteTaxId(customer, old.id);
  } catch (e) {
    console.error('fiche non recopiée chez Stripe', (e as Error).message);
  }
}

/** Pays de la fiche ; undefined si elle n'est pas remplie. */
const countryOf = async (cfg: AccessEnv, userId: string) =>
  (await rows<{ country: string }>(await rest(cfg, `student_details?user_id=eq.${userId}&select=country`), 'student_details'))[0]?.country;

const LIVE = ['active', 'trialing', 'past_due'];
const iso = (seconds: number) => new Date(seconds * 1000).toISOString();

async function currentSubscription(stripe: Stripe, customer: string): Promise<Stripe.Subscription | null> {
  const { data } = await stripe.subscriptions.list({ customer, status: 'all', limit: 20 });
  const ours = data.filter((s) => s.status !== 'incomplete' && s.status !== 'incomplete_expired');
  return ours.find((s) => LIVE.includes(s.status)) ?? ours[0] ?? null; // sinon, le plus récent
}

const offerOf = (s: Stripe.Subscription): Offer => (s.items.data[0].price.recurring?.interval === 'year' ? 'year' : 'month');

/** Recopie l'état de l'abonnement Stripe dans les droits de l'élève. */
async function sync(cfg: AccessEnv, stripe: Stripe, userId: string, customer: string): Promise<Stripe.Subscription | null> {
  const sub = await currentSubscription(stripe, customer);
  if (!sub) return null; // jamais payé : l'essai suit son cours
  type Row = { plan: string; billing: Offer | null; period_start: string; period_end: string; minutes_quota: number };
  const [row] = await rows<Row>(await rest(cfg, `entitlements?user_id=eq.${userId}&select=plan,billing,period_start,period_end,minutes_quota`), 'entitlements');
  let patch: Record<string, unknown>;
  if (LIVE.includes(sub.status)) {
    const item = sub.items.data[0];
    const start = item.current_period_start;
    const unpaid = sub.status === 'past_due';
    const end = unpaid ? Math.min(item.current_period_end, start + GRACE_DAYS * 86_400) : item.current_period_end;
    // Même période : les jours ou minutes ajoutés par l'administrateur sont gardés.
    const same = row?.billing != null && Date.parse(row.period_start) === start * 1000;
    patch = {
      plan: 'monthly', status: 'active', billing: offerOf(sub), period_start: iso(start),
      period_end: same && !unpaid && Date.parse(row.period_end) > end * 1000 ? row.period_end : iso(end),
      minutes_quota: same ? Math.max(row.minutes_quota, MONTHLY_MINUTES) : MONTHLY_MINUTES,
    };
  } else {
    if (!row?.billing) return sub; // droits accordés à la main : un ancien abonnement terminé n'y touche pas
    patch = { status: 'inactive' };
  }
  const res = await rest(cfg, `entitlements?user_id=eq.${userId}`, {
    method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ ...patch, updated_at: new Date().toISOString() }),
  });
  if (!res.ok) throw new Error(`entitlements HTTP ${res.status}`);
  return sub;
}

let offersCache: { key: string; at: number; offers: { id: Offer; price: string; amount: number; currency: string }[] } | null = null;

async function loadOffers(stripe: Stripe, key: string) {
  if (offersCache?.key === key && Date.now() - offersCache.at < 600_000) return offersCache.offers;
  const { data } = await stripe.prices.list({ lookup_keys: Object.values(OFFER_KEYS), active: true });
  const offers = (Object.keys(OFFER_KEYS) as Offer[]).flatMap((id) => {
    const p = data.find((x) => x.lookup_key === OFFER_KEYS[id]);
    return p?.unit_amount ? [{ id, price: p.id, amount: p.unit_amount, currency: p.currency }] : [];
  });
  offersCache = { key, at: Date.now(), offers };
  return offers;
}

const view = (sub: Stripe.Subscription | null) =>
  sub && LIVE.includes(sub.status)
    ? { offer: offerOf(sub), status: sub.status, until: iso(sub.items.data[0].current_period_end), ending: sub.cancel_at_period_end || sub.cancel_at !== null }
    : null;

const UIS = ['fr', 'en', 'es', 'pt', 'de'] as const;
const uiOf = (v: unknown) => UIS.find((u) => u === v) ?? 'fr';

/** Sans réglage Stripe : rien à vendre, et l'appli n'affiche aucun bouton de paiement. */
export async function billingInfo(cfg: AccessEnv, env: BillingEnv | null, auth: string | undefined): Promise<BillingResult> {
  const userId = await verifyUser(cfg, auth);
  if (!userId) return { status: 401, body: { error: 'Connecte-toi pour continuer.' } };
  if (!env) return { status: 200, body: { offers: [], subscription: null, closed: false } };
  const stripe = stripeFor(env.secretKey);
  const customer = await customerOf(cfg, userId);
  const [offers, sub, country] = await Promise.all([
    legalReady() ? loadOffers(stripe, env.secretKey) : [], customer ? currentSubscription(stripe, customer) : null, countryOf(cfg, userId),
  ]);
  const closed = offers.length > 0 && country !== undefined && !SALE_COUNTRIES.has(country);
  return { status: 200, body: { offers: closed ? [] : offers.map(({ price: _, ...o }) => o), subscription: view(sub), closed } };
}

export async function billingAction(
  cfg: AccessEnv, env: BillingEnv | null, auth: string | undefined, action: 'checkout' | 'portal' | 'sync', body: Record<string, unknown>,
): Promise<BillingResult> {
  const userId = await verifyUser(cfg, auth);
  if (!userId) return { status: 401, body: { error: 'Connecte-toi pour continuer.' } };
  if (!env) return { status: 503, body: { error: 'Le paiement n’est pas encore ouvert.' } };
  const stripe = stripeFor(env.secretKey);

  if (action !== 'checkout') {
    const customer = await customerOf(cfg, userId);
    if (!customer) return { status: 404, body: { error: 'Aucun abonnement sur ce compte.' } };
    if (action === 'sync') return { status: 200, body: { subscription: view(await sync(cfg, stripe, userId, customer)) } };
    await syncCustomer(cfg, stripe, userId, customer);
    const { url } = await stripe.billingPortal.sessions.create({ customer, return_url: `${env.appUrl}/?abonnement=retour`, locale: uiOf(body.ui) });
    return { status: 200, body: { url } };
  }

  if (!legalReady()) return { status: 503, body: { error: 'Le paiement n’est pas encore ouvert.' } };
  if (body.accept !== true) return { status: 400, body: { error: 'Accepte les conditions de vente pour continuer.' } };
  const offer = (await loadOffers(stripe, env.secretKey)).find((o) => o.id === body.offer);
  if (!offer) return { status: 400, body: { error: 'Choisis une formule.' } };
  const country = await countryOf(cfg, userId);
  if (!country) return { status: 400, body: { error: 'Remplis d’abord ta fiche dans « Mon compte ».' } };
  if (!SALE_COUNTRIES.has(country)) return { status: 403, body: { error: 'Les abonnements ne sont pas encore ouverts dans ton pays.' } };
  const customer = await ensureCustomer(cfg, stripe, userId);
  const sub = await currentSubscription(stripe, customer);
  if (sub && LIVE.includes(sub.status)) {
    await sync(cfg, stripe, userId, customer);
    return { status: 409, body: { error: 'Tu as déjà un abonnement.' } };
  }
  await syncCustomer(cfg, stripe, userId, customer);
  const proof = { user_id: userId, cgv_version: legal.version, cgv_accepted_at: new Date().toISOString() };
  const session = await stripe.checkout.sessions.create({
    mode: 'subscription', customer, locale: uiOf(body.ui), client_reference_id: userId,
    line_items: [{ price: offer.price, quantity: 1 }],
    subscription_data: { metadata: proof }, metadata: proof,
    allow_promotion_codes: true,
    expires_at: Math.floor(Date.now() / 1000) + 35 * 60, // pas de vieille page de paiement qui traîne
    success_url: `${env.appUrl}/?abonnement=ok`, cancel_url: `${env.appUrl}/?abonnement=annule`,
  });
  return { status: 200, body: { url: session.url } };
}

/** Message de Stripe. Une erreur (502) le fait renvoyer plus tard par Stripe. */
export async function billingWebhook(cfg: AccessEnv, env: BillingEnv | null, raw: Buffer, signature: string | undefined): Promise<BillingResult> {
  if (!env) return { status: 503, body: { error: 'STRIPE_SECRET_KEY manquante.' } };
  const stripe = stripeFor(env.secretKey);
  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(raw, signature ?? '', env.webhookSecret);
  } catch {
    return { status: 400, body: { error: 'bad signature' } };
  }
  const { customer } = event.data.object as { customer?: string | { id: string } | null };
  const id = typeof customer === 'string' ? customer : customer?.id;
  if (id) {
    const [row] = await rows<{ user_id: string }>(await rest(cfg, `billing_customers?stripe_customer_id=eq.${encodeURIComponent(id)}&select=user_id`), 'billing_customers');
    if (row) await sync(cfg, stripe, row.user_id, id); // inconnu : compte supprimé, ou autre activité du même compte Stripe
  }
  return { status: 200, body: { received: true } };
}

/** Avant de supprimer un compte : arrêter les prélèvements. Lance une erreur si ce n'est pas certain. */
export async function cancelSubscriptions(cfg: AccessEnv, env: BillingEnv | null, userId: string): Promise<void> {
  if (!env) return;
  const customer = await customerOf(cfg, userId);
  if (!customer) return;
  const stripe = stripeFor(env.secretKey);
  const { data } = await stripe.subscriptions.list({ customer, limit: 20 }); // sans les abonnements déjà annulés
  for (const s of data) await stripe.subscriptions.cancel(s.id);
}
