import { pool } from "../db.js";
import {
  stripeReady,
  tipoToPriceId,
  createCheckoutSession,
  retrieveSubscription,
  constructWebhookEvent,
} from "../libs/stripe.js";
import { frontendBaseUrl } from "../libs/url.js";
import { loadAcceso } from "../libs/acceso.js";

const TIPOS_VALIDOS = ["unico", "ilimitado"];

// Identificador de app para aislar los webhooks cuando se comparte la cuenta
// de Stripe con otros proyectos (p. ej. GitCompositor).
const STRIPE_APP_ID = process.env.STRIPE_APP_ID || "globalcode";

const idOf = (value) =>
  typeof value === "string" ? value : value?.id || null;

const periodEndOf = (subscription) => {
  const raw =
    subscription?.current_period_end ||
    subscription?.items?.data?.[0]?.current_period_end ||
    null;
  return raw ? new Date(raw * 1000) : null;
};

const isActiveStatus = (status) =>
  status === "active" || status === "trialing";

// Marcador de app en los metadatos de Stripe (checkout, suscripción e invoices).
const appOf = (objeto) =>
  objeto?.metadata?.app ||
  objeto?.subscription_details?.metadata?.app ||
  null;

const customerConocido = async (customer) => {
  if (!customer) return false;
  const { rows } = await pool.query(
    "SELECT 1 FROM usuarios WHERE stripe_customer_id=$1 LIMIT 1",
    [customer]
  );
  return rows.length > 0;
};

// Un evento pertenece a GlobalCode si trae el marcador de app o, como
// fallback, si su cliente ya está registrado en nuestra base de datos.
const perteneceAGlobalCode = async (event) => {
  const objeto = event?.data?.object || {};
  if (appOf(objeto) === STRIPE_APP_ID) return true;
  return customerConocido(idOf(objeto.customer));
};

const recordPayment = async ({
  idusuario,
  customer,
  subscriptionId,
  paymentIntentId,
  monto,
  estado,
  metadata = {},
}) => {
  try {
    await pool.query(
      `INSERT INTO pagos
         (idusuario, stripe_customer_id, stripe_subscription_id,
          stripe_payment_intent_id, monto, estado, metadata)
       VALUES ($1,$2,$3,$4,$5,$6,$7)`,
      [
        idusuario,
        customer,
        subscriptionId,
        paymentIntentId,
        monto,
        estado,
        JSON.stringify(metadata),
      ]
    );
  } catch (error) {
    console.error("[stripe] No se pudo registrar el pago:", error.message);
  }
};

//#region Endpoints autenticados
export const getStatus = async (req, res) => {
  try {
    const info = await loadAcceso(req.user.id);
    if (!info) {
      return res.status(404).json({ message: "Usuario no encontrado!!" });
    }
    return res.json(info);
  } catch (error) {
    console.error("[payments:status] Error:", error);
    return res.status(500).json({ message: "Error interno del servidor" });
  }
};

export const createCheckout = async (req, res) => {
  const { tipo } = req.body;

  if (!TIPOS_VALIDOS.includes(tipo)) {
    return res.status(400).json({ message: "Tipo de pago no válido." });
  }

  const priceId = tipoToPriceId(tipo);
  if (!stripeReady() || !priceId) {
    return res.status(503).json({
      message:
        "La pasarela de pago no está disponible. Configuración de precios inválida.",
    });
  }

  try {
    const { rows } = await pool.query(
      "SELECT correoregistro, stripe_customer_id FROM usuarios WHERE idusuario=$1",
      [req.user.id]
    );

    if (rows.length === 0) {
      return res.status(404).json({ message: "Usuario no encontrado!!" });
    }

    const { correoregistro, stripe_customer_id } = rows[0];
    const base = frontendBaseUrl();
    const esSuscripcion = tipo === "ilimitado";

    const params = {
      mode: esSuscripcion ? "subscription" : "payment",
      customer: stripe_customer_id || undefined,
      customer_email: stripe_customer_id ? undefined : correoregistro,
      line_items: [{ price: priceId, quantity: 1 }],
      client_reference_id: String(req.user.id),
      metadata: {
        idusuario: String(req.user.id),
        tipo,
        app: STRIPE_APP_ID,
      },
      success_url: `${base}/home?pago=ok`,
      cancel_url: `${base}/planes?pago=cancel`,
    };

    if (esSuscripcion) {
      params.subscription_data = {
        metadata: {
          idusuario: String(req.user.id),
          tipo,
          app: STRIPE_APP_ID,
        },
      };
    }

    const session = await createCheckoutSession(params);
    return res.json({ url: session.url });
  } catch (error) {
    const message = String(error.message || "");
    const localStripeMismatch =
      process.env.NODE_ENV !== "production" &&
      /no such price/i.test(message) &&
      /(test mode|live mode)/i.test(message);

    if (localStripeMismatch) {
      return res.status(409).json({
        message:
          "El proceso de pago debe realizarse en producción. La configuración de Stripe en local no coincide con los precios de producción.",
        code: "STRIPE_MODE_MISMATCH",
      });
    }

    console.error("[payments:checkout] Error:", error);
    return res.status(500).json({ message: "No se pudo iniciar el pago." });
  }
};
//#endregion

//#region Webhook (fuente de verdad)
const onCheckoutCompleted = async (session) => {
  const idusuario = Number(
    session.client_reference_id || session.metadata?.idusuario
  );
  if (!idusuario) return;

  const customer = idOf(session.customer);
  const tipo = session.metadata?.tipo;

  // Pago único: otorga acceso ilimitado durante 24 h y desbloquea la cuenta
  // para que el usuario pueda editar y enviar todas las peticiones que quiera.
  if (session.mode === "payment") {
    await pool.query(
      `UPDATE usuarios
          SET plan = 'unico',
              acceso_unico_hasta = now() + interval '24 hours',
              test_creditos = 0,
              test_enviado = false,
              stripe_customer_id = COALESCE($1, stripe_customer_id)
        WHERE idusuario = $2`,
      [customer, idusuario]
    );

    await recordPayment({
      idusuario,
      customer,
      subscriptionId: null,
      paymentIntentId: idOf(session.payment_intent),
      monto: (session.amount_total || 0) / 100,
      estado: "paid",
      metadata: { type: "checkout.session.completed", tipo: tipo || "unico" },
    });
    return;
  }

  // Suscripción mensual ilimitada.
  const subscriptionId = idOf(session.subscription);
  let status = "active";
  let periodEnd = null;

  if (subscriptionId) {
    try {
      const sub = await retrieveSubscription(subscriptionId);
      status = sub.status;
      periodEnd = periodEndOf(sub);
    } catch (error) {
      console.error("[stripe] No se pudo leer la suscripción:", error.message);
    }
  }

  await pool.query(
    `UPDATE usuarios
        SET plan = 'ilimitado',
            subscription_status = $1,
            stripe_customer_id = $2,
            stripe_subscription_id = $3,
            current_period_end = $4,
            test_enviado = false
      WHERE idusuario = $5`,
    [status, customer, subscriptionId, periodEnd, idusuario]
  );

  await recordPayment({
    idusuario,
    customer,
    subscriptionId,
    paymentIntentId: idOf(session.payment_intent),
    monto: (session.amount_total || 0) / 100,
    estado: "paid",
    metadata: { type: "checkout.session.completed", tipo: "ilimitado" },
  });
};

const onSubscriptionUpserted = async (subscription) => {
  const customer = idOf(subscription.customer);
  const periodEnd = periodEndOf(subscription);
  const idusuario = Number(subscription.metadata?.idusuario) || null;
  const activo = isActiveStatus(subscription.status);
  const plan = activo ? "ilimitado" : "free";

  if (idusuario) {
    await pool.query(
      `UPDATE usuarios
          SET plan = $1,
              subscription_status = $2,
              stripe_customer_id = COALESCE($3, stripe_customer_id),
              stripe_subscription_id = $4,
              current_period_end = $5,
              test_enviado = CASE WHEN $6 THEN false ELSE test_enviado END
        WHERE idusuario = $7`,
      [
        plan,
        subscription.status,
        customer,
        subscription.id,
        periodEnd,
        activo,
        idusuario,
      ]
    );
    return;
  }

  if (customer) {
    await pool.query(
      `UPDATE usuarios
          SET plan = $1,
              subscription_status = $2,
              stripe_subscription_id = $3,
              current_period_end = $4,
              test_enviado = CASE WHEN $5 THEN false ELSE test_enviado END
        WHERE stripe_customer_id = $6`,
      [plan, subscription.status, subscription.id, periodEnd, activo, customer]
    );
  }
};

const onSubscriptionDeleted = async (subscription) => {
  const customer = idOf(subscription.customer);
  if (!customer) return;
  await pool.query(
    `UPDATE usuarios
        SET subscription_status = 'canceled', plan = 'free'
      WHERE stripe_customer_id = $1`,
    [customer]
  );
};

const onInvoicePaid = async (invoice) => {
  const customer = idOf(invoice.customer);
  const subscriptionId = idOf(invoice.subscription);
  const idusuario =
    Number(invoice.subscription_details?.metadata?.idusuario) ||
    Number(invoice.metadata?.idusuario) ||
    null;

  if (subscriptionId) {
    try {
      const sub = await retrieveSubscription(subscriptionId);
      await onSubscriptionUpserted(sub);
    } catch (error) {
      console.error("[stripe] invoice.paid / suscripción:", error.message);
    }
  }

  let resolvedId = idusuario;
  if (!resolvedId && customer) {
    const { rows } = await pool.query(
      "SELECT idusuario FROM usuarios WHERE stripe_customer_id=$1",
      [customer]
    );
    resolvedId = rows[0]?.idusuario || null;
  }

  if (resolvedId) {
    await recordPayment({
      idusuario: resolvedId,
      customer,
      subscriptionId,
      paymentIntentId: idOf(invoice.payment_intent),
      monto: (invoice.amount_paid || 0) / 100,
      estado: "paid",
      metadata: { type: "invoice.paid" },
    });
  }
};

const onInvoiceFailed = async (invoice) => {
  const customer = idOf(invoice.customer);
  if (customer) {
    await pool.query(
      "UPDATE usuarios SET subscription_status='past_due' WHERE stripe_customer_id=$1",
      [customer]
    );
  }

  const idusuario =
    Number(invoice.subscription_details?.metadata?.idusuario) ||
    Number(invoice.metadata?.idusuario) ||
    null;

  if (idusuario) {
    await recordPayment({
      idusuario,
      customer,
      subscriptionId: idOf(invoice.subscription),
      paymentIntentId: idOf(invoice.payment_intent),
      monto: (invoice.amount_due || 0) / 100,
      estado: "failed",
      metadata: { type: "invoice.payment_failed" },
    });
  }
};

const handleEvent = async (event) => {
  switch (event.type) {
    case "checkout.session.completed":
      return onCheckoutCompleted(event.data.object);
    case "customer.subscription.created":
    case "customer.subscription.updated":
      return onSubscriptionUpserted(event.data.object);
    case "customer.subscription.deleted":
      return onSubscriptionDeleted(event.data.object);
    case "invoice.paid":
      return onInvoicePaid(event.data.object);
    case "invoice.payment_failed":
      return onInvoiceFailed(event.data.object);
    default:
      return;
  }
};

export const webhook = async (req, res) => {
  const signature = req.headers["stripe-signature"];

  let event;
  try {
    event = constructWebhookEvent(req.body, signature);
  } catch (error) {
    console.error("[stripe] Firma de webhook inválida:", error.message);
    return res.status(400).send(`Webhook Error: ${error.message}`);
  }

  try {
    // Aísla eventos de otras apps que comparten la misma cuenta de Stripe.
    if (!(await perteneceAGlobalCode(event))) {
      return res.json({ received: true, ignored: true });
    }

    // Idempotencia: si el evento ya se procesó, no se repite.
    const inserted = await pool.query(
      `INSERT INTO stripe_eventos (stripe_event_id, tipo)
       VALUES ($1, $2)
       ON CONFLICT (stripe_event_id) DO NOTHING
       RETURNING id`,
      [event.id, event.type]
    );

    if (inserted.rowCount === 0) {
      return res.json({ received: true, duplicate: true });
    }

    try {
      await handleEvent(event);
    } catch (error) {
      // Se libera el evento para que Stripe pueda reintentar.
      await pool
        .query("DELETE FROM stripe_eventos WHERE stripe_event_id=$1", [event.id])
        .catch(() => {});
      throw error;
    }

    return res.json({ received: true });
  } catch (error) {
    console.error("[stripe] Error procesando webhook:", error.message);
    return res.status(500).json({ message: error.message });
  }
};
//#endregion
