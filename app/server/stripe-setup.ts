// Prépare le compte Stripe : le produit, les deux prix, la page « gérer mon abonnement » et les messages vers l'appli.
// À lancer une fois par compte (test, puis réel) ; peut être relancé : ce qui existe est gardé.
//
//   STRIPE_SECRET_KEY et DOMAIN viennent du fichier .env.
//   La sortie standard ne contient que la ligne STRIPE_WEBHOOK_SECRET=… à ajouter au .env :
//     docker compose run --rm -T web node server/stripe-setup.ts >> .env
//   Les explications s'affichent à l'écran (sortie d'erreur).

import Stripe from 'stripe';
import { OFFER_KEYS } from './billing.ts';

// Prix TTC, en centimes. Changer un montant puis relancer : les nouveaux abonnés paient le nouveau prix.
const PRICES = { month: 50_00, year: 500_00 };
const CURRENCY = 'eur';

const { STRIPE_SECRET_KEY: key, DOMAIN, STRIPE_WEBHOOK_SECRET } = process.env;
if (!key || !DOMAIN) {
  console.error('STRIPE_SECRET_KEY ou DOMAIN manque dans le fichier .env.');
  process.exit(1);
}
const stripe = new Stripe(key);
const say = (s: string) => console.error(s);
say(/^(sk|rk)_test_/.test(key) ? 'Compte Stripe en mode TEST (aucun vrai paiement).' : 'Compte Stripe en mode RÉEL.');

const { data: existing } = await stripe.prices.list({ lookup_keys: Object.values(OFFER_KEYS), active: true });
let product = existing[0]?.product as string | undefined;
if (!product) {
  product = (await stripe.products.create({ name: 'MyTeacher', description: 'Cours de langue avec un prof IA : 900 minutes par mois.' })).id;
  say('Produit créé.');
}
for (const offer of ['month', 'year'] as const) {
  const old = existing.find((p) => p.lookup_key === OFFER_KEYS[offer]);
  if (old?.unit_amount === PRICES[offer] && old.currency === CURRENCY) {
    say(`Prix « ${offer} » déjà en place : ${PRICES[offer] / 100} €.`);
    continue;
  }
  await stripe.prices.create({
    product, currency: CURRENCY, unit_amount: PRICES[offer], recurring: { interval: offer },
    tax_behavior: 'inclusive', lookup_key: OFFER_KEYS[offer], transfer_lookup_key: true,
  });
  say(`Prix « ${offer} » créé : ${PRICES[offer] / 100} €.`);
}

const { data: portals } = await stripe.billingPortal.configurations.list({ is_default: true, active: true });
if (!portals.length) {
  await stripe.billingPortal.configurations.create({
    business_profile: { privacy_policy_url: `https://${DOMAIN}/conditions#rgpd`, terms_of_service_url: `https://${DOMAIN}/conditions` },
    features: {
      invoice_history: { enabled: true },
      payment_method_update: { enabled: true },
      subscription_cancel: { enabled: true, mode: 'at_period_end' },
    },
  });
  say('Page « gérer mon abonnement » créée.');
}

const url = `https://${DOMAIN}/api/billing/webhook`;
const { data: hooks } = await stripe.webhookEndpoints.list({ limit: 100 });
const hook = hooks.find((h) => h.url === url);
if (hook && STRIPE_WEBHOOK_SECRET) {
  say('Messages de Stripe vers l’appli : déjà en place.');
} else {
  if (hook) await stripe.webhookEndpoints.del(hook.id); // son secret n'est plus lisible : on le recrée
  const made = await stripe.webhookEndpoints.create({
    url,
    enabled_events: ['checkout.session.completed', 'customer.subscription.created', 'customer.subscription.updated', 'customer.subscription.deleted', 'invoice.paid', 'invoice.payment_failed'],
  });
  console.log(`\nSTRIPE_WEBHOOK_SECRET=${made.secret}`);
  say('Messages de Stripe vers l’appli : en place.');
}
say('Terminé.');
