import { pool } from "../db.js";

// Horas que tiene el usuario para completar el proceso desde que descarga
// la documentación del test. Al vencer, se bloquean todas las peticiones.
export const DOC_VIGENCIA_HORAS = 120;
const DOC_VIGENCIA_MS = DOC_VIGENCIA_HORAS * 60 * 60 * 1000;

// El plan de pago único otorga acceso ilimitado durante 24 h.
export const ACCESO_UNICO_HORAS = 24;

// Deriva el estado de acceso a la Petición de Test a partir de las columnas
// del usuario: suscripción mensual (ilimitado) o ventana de 24 h del pago único.
export const getAccesoInfo = (usuario = {}) => {
  const now = new Date();
  const periodEnd = usuario.current_period_end
    ? new Date(usuario.current_period_end)
    : null;

  const suscripcionActiva =
    (usuario.subscription_status === "active" ||
      usuario.subscription_status === "trialing") &&
    (periodEnd === null || periodEnd > now);

  const testEnviado = usuario.test_enviado === true;

  // Plan de pago único: ventana de 24 h con subidas y envíos ilimitados.
  const accesoUnicoHasta = usuario.acceso_unico_hasta
    ? new Date(usuario.acceso_unico_hasta)
    : null;
  const unicoActivo = accesoUnicoHasta ? now < accesoUnicoHasta : false;
  const unicoVencido = accesoUnicoHasta ? now >= accesoUnicoHasta : false;

  const descargadaEn = usuario.documentacion_descargada_en
    ? new Date(usuario.documentacion_descargada_en)
    : null;
  const fechaLimite = descargadaEn
    ? new Date(descargadaEn.getTime() + DOC_VIGENCIA_MS)
    : null;
  const plazoVencido = fechaLimite ? now >= fechaLimite : false;

  const tieneAcceso = suscripcionActiva || unicoActivo;
  // Se bloquea cuando vence el plazo de la documentación o cuando termina la
  // ventana de 24 h del pago único (sin suscripción activa). Durante la ventana
  // activa el usuario no tiene límite de peticiones.
  const bloqueado = plazoVencido || (unicoVencido && !suscripcionActiva);

  return {
    plan: usuario.plan || "free",
    subscriptionStatus: usuario.subscription_status ?? null,
    currentPeriodEnd: periodEnd ? periodEnd.toISOString() : null,
    suscripcionActiva,
    testEnviado,
    tieneAcceso,
    bloqueado,
    accesoUnicoHasta: accesoUnicoHasta ? accesoUnicoHasta.toISOString() : null,
    unicoActivo,
    unicoVencido,
    accesoUnicoHoras: ACCESO_UNICO_HORAS,
    documentacionDescargadaEn: descargadaEn ? descargadaEn.toISOString() : null,
    fechaLimite: fechaLimite ? fechaLimite.toISOString() : null,
    plazoVencido,
    vigenciaHoras: DOC_VIGENCIA_HORAS,
    testCreditos: Number(usuario.test_creditos) || 0,
  };
};

export const loadAcceso = async (idusuario) => {
  const { rows } = await pool.query(
    `SELECT plan, subscription_status, current_period_end,
            test_creditos, test_enviado, documentacion_descargada_en,
            acceso_unico_hasta
       FROM usuarios WHERE idusuario=$1`,
    [idusuario]
  );
  if (rows.length === 0) return null;
  return getAccesoInfo(rows[0]);
};
