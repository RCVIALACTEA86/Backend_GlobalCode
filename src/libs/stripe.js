import Stripe from "stripe";

const STRIPE_SECRET_KEY = process.env.STRIPE_SECRET_KEY;
const STRIPE_WEBHOOK_SECRET = process.env.STRIPE_WEBHOOK_SECRET;

// Null-guard: si no hay clave configurada (desarrollo sin Stripe) no se
// inicializa el SDK y los endpoints responden con un error controlado.
const stripe = STRIPE_SECRET_KEY ? new Stripe(STRIPE_SECRET_KEY) : null;

// Tipos de pago: 'unico' (pago único de una petición) e 'ilimitado' (mensual).
const PRICES = {
  unico: process.env.STRIPE_PRICE_TEST_UNICO,
  ilimitado: process.env.STRIPE_PRICE_ILIMITADO,
};

export const stripeReady = () => Boolean(stripe);

export const tipoToPriceId = (tipo) => {
  const priceId = PRICES[tipo];
  if (!priceId) return null;
  if (!priceId.startsWith("price_")) {
    console.warn(
      `[stripe] Valor de precio inválido para "${tipo}": debe ser un Price ID que inicie con "price_", no "${priceId}".`
    );
    return null;
  }
  return priceId;
};

export const createCheckoutSession = (params) => {
  if (!stripe) throw new Error("Stripe no está configurado.");
  return stripe.checkout.sessions.create(params);
};

export const retrieveSubscription = (id) => {
  if (!stripe) throw new Error("Stripe no está configurado.");
  return stripe.subscriptions.retrieve(id);
};

export const constructWebhookEvent = (payload, signature) => {
  if (!stripe || !STRIPE_WEBHOOK_SECRET) {
    throw new Error("Stripe webhook no está configurado.");
  }
  return stripe.webhooks.constructEvent(
    payload,
    signature,
    STRIPE_WEBHOOK_SECRET
  );
};
