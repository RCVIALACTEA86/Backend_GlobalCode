import crypto from "node:crypto";
import nodemailer from "nodemailer";
import { pool } from "../db.js";
import { KEY_SECRET } from "../config.js";

const ALGORITHM = "aes-256-gcm";
const encryptionKey = crypto.scryptSync(KEY_SECRET, "globalcode-correo-config", 32);

export function cifrarSecreto(texto) {
  if (!texto) return null;
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv(ALGORITHM, encryptionKey, iv);
  const datos = Buffer.concat([cipher.update(String(texto), "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `v1:${iv.toString("hex")}:${tag.toString("hex")}:${datos.toString("hex")}`;
}

export function descifrarSecreto(payload) {
  if (!payload) return "";
  try {
    const [version, ivHex, tagHex, datosHex] = String(payload).split(":");
    if (version !== "v1" || !ivHex || !tagHex || !datosHex) return "";
    const decipher = crypto.createDecipheriv(
      ALGORITHM,
      encryptionKey,
      Buffer.from(ivHex, "hex")
    );
    decipher.setAuthTag(Buffer.from(tagHex, "hex"));
    const datos = Buffer.concat([
      decipher.update(Buffer.from(datosHex, "hex")),
      decipher.final(),
    ]);
    return datos.toString("utf8");
  } catch {
    return "";
  }
}

const CORREO_COLUMNS = `id, activo, predeterminado, host, puerto, seguro, usuario, password,
                        remitente_nombre, remitente_correo, actualizado_en`;

export async function listarCorreosConfig() {
  const { rows } = await pool.query(
    `SELECT ${CORREO_COLUMNS}
       FROM correo_config
      ORDER BY predeterminado DESC, id ASC`
  );
  return rows;
}

export async function loadCorreoConfig(id = null) {
  if (id != null) {
    const { rows } = await pool.query(
      `SELECT ${CORREO_COLUMNS}
         FROM correo_config
        WHERE id = $1`,
      [id]
    );
    return rows[0] ?? null;
  }

  const { rows } = await pool.query(
    `SELECT ${CORREO_COLUMNS}
       FROM correo_config
      ORDER BY predeterminado DESC, activo DESC, id ASC
      LIMIT 1`
  );
  return rows[0] ?? null;
}

export function configPublica(row) {
  if (!row) {
    return {
      id: null,
      configurado: false,
      activo: true,
      predeterminado: false,
      host: "",
      puerto: 465,
      seguro: true,
      usuario: "",
      tienePassword: false,
      remitente_nombre: "",
      remitente_correo: "",
      actualizado_en: null,
    };
  }

  const password = descifrarSecreto(row.password);
  return {
    id: row.id,
    configurado: Boolean(row.host && row.usuario && password),
    activo: row.activo !== false,
    predeterminado: row.predeterminado === true,
    host: row.host || "",
    puerto: Number(row.puerto) || 465,
    seguro: row.seguro !== false,
    usuario: row.usuario || "",
    tienePassword: Boolean(password),
    remitente_nombre: row.remitente_nombre || "",
    remitente_correo: row.remitente_correo || "",
    actualizado_en: row.actualizado_en,
  };
}

export function crearTransportador(config) {
  const password = descifrarSecreto(config.password);
  if (!password) {
    throw new Error("La contraseña del correo no está configurada o no se pudo leer");
  }
  return nodemailer.createTransport({
    host: config.host,
    port: Number(config.puerto),
    secure: config.seguro !== false,
    auth: { user: config.usuario, pass: password },
    connectionTimeout: 20000,
    greetingTimeout: 20000,
    socketTimeout: 30000,
  });
}

const configPuenteCorreo = () => ({
  url: String(process.env.CPANEL_MAIL_URL || "").trim(),
  secret: String(process.env.CPANEL_MAIL_SECRET || "").trim(),
});

export const isCpanelBridgeConfigured = () => {
  const { url, secret } = configPuenteCorreo();
  return Boolean(url && secret);
};

const solicitarPuenteCorreo = async (payload) => {
  const { url, secret } = configPuenteCorreo();
  if (!url || !secret) {
    throw new Error("El puente de correo de cPanel no está configurado");
  }

  let response;
  try {
    response = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-GlobalCode-Secret": secret,
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(45000),
    });
  } catch (error) {
    throw new Error(`No se pudo conectar con el puente de correo de cPanel: ${error.message}`);
  }

  let data = null;
  try {
    data = await response.json();
  } catch {
    data = null;
  }

  if (!response.ok || !data?.ok) {
    const detalle = data?.error || `respuesta HTTP ${response.status}`;
    throw new Error(`El puente de correo de cPanel rechazó la solicitud: ${detalle}`);
  }

  return data;
};

const construirSmtpPuente = (config) => {
  const password = config?.password ? descifrarSecreto(config.password) : "";
  if (!config?.host || !config?.usuario || !password) {
    throw new Error("La configuración de correo seleccionada está incompleta");
  }
  return {
    host: String(config.host).trim(),
    port: Number(config.puerto) || 465,
    secure: config.seguro !== false,
    user: String(config.usuario).trim(),
    password,
  };
};

export const probarPuenteCorreo = async (config) =>
  solicitarPuenteCorreo({
    action: "ping",
    smtp: construirSmtpPuente(config),
  });

const enviarCorreoPorPuente = async ({
  to,
  subject,
  html,
  replyTo,
  attachments,
  config,
}) => {
  const fromEmail = String(config.remitente_correo || config.usuario || "").trim();
  const nombreConfig = String(config.remitente_nombre || "").trim();
  const fromName =
    nombreConfig &&
    nombreConfig.toLowerCase() !== fromEmail.toLowerCase() &&
    !nombreConfig.includes("@")
      ? nombreConfig
      : "";
  const adjuntos = (attachments || []).map((item) => {
    const contenido = Buffer.isBuffer(item.content)
      ? item.content
      : Buffer.from(String(item.content ?? ""), "utf8");
    return {
      filename: item.filename || "adjunto",
      contentType: item.contentType || "application/octet-stream",
      cid: item.cid || "",
      contentBase64: contenido.toString("base64"),
    };
  });

  return solicitarPuenteCorreo({
    action: "send",
    to,
    subject,
    html,
    replyTo: replyTo || "",
    fromName,
    fromEmail,
    smtp: construirSmtpPuente(config),
    attachments: adjuntos,
  });
};

// Envío de correo con la configuración guardada (preparado para notificaciones
// automáticas). Requiere que la configuración esté activa y completa.
export async function enviarCorreo({
  to,
  subject,
  text,
  html,
  replyTo,
  configId = null,
  attachments = [],
}) {
  const config = await loadCorreoConfig(configId);
  const remitente = config
    ? String(config.remitente_correo || config.usuario || "").trim()
    : "";

  if (!config || config.activo === false || !remitente) {
    throw new Error("El correo saliente no está configurado o está desactivado");
  }

  if (isCpanelBridgeConfigured()) {
    return enviarCorreoPorPuente({ to, subject, html, replyTo, attachments, config });
  }

  if (!config.host || !config.usuario || !config.password) {
    throw new Error("El correo saliente no está configurado o está desactivado");
  }

  const transporter = crearTransportador(config);
  try {
    return await transporter.sendMail({
      from: {
        name: config.remitente_nombre || "CodeGlobal",
        address: remitente,
      },
      to,
      subject,
      text,
      html,
      attachments,
      replyTo: replyTo || undefined,
    });
  } finally {
    transporter.close();
  }
}
