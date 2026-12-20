import { pool } from "../db.js";
import {
  descifrarSecreto,
  enviarCorreo,
  isCpanelBridgeConfigured,
  loadCorreoConfig,
} from "../libs/mailer.js";

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const normalizarCorreo = (value) => {
  const correo = String(value ?? "")
    .trim()
    .toLowerCase();
  return correo || "";
};

export const reemplazarEtiquetas = (texto, valores) =>
  String(texto ?? "").replace(
    /EtiquetaNombre|EtiquetaCorreo|EtiquetaFolioEmpresa|EtiquetaFolioAcceso/g,
    (etiqueta) => valores[etiqueta] ?? etiqueta
  );

export const insertarFirmaEnHtml = (html, firmaHtml) => {
  const contenido = String(html ?? "");
  if (!firmaHtml) return contenido;

  if (/<\/body\s*>/i.test(contenido)) {
    return contenido.replace(/<\/body\s*>/i, (cierre) => `${firmaHtml}\n${cierre}`);
  }
  if (/<\/html\s*>/i.test(contenido)) {
    return contenido.replace(/<\/html\s*>/i, (cierre) => `${firmaHtml}\n${cierre}`);
  }
  return `${contenido}\n${firmaHtml}`;
};

export const procesarCorreoAutomatico = async (req, res) => {
  const { configId, plantillaId, folioEmpresa } = req.body;

  try {
    const config = await loadCorreoConfig(configId);
    if (!config) {
      return res.status(404).json({ message: "Configuración de correo no encontrada" });
    }
    if (config.activo === false) {
      return res.status(400).json({
        message: "El correo remitente seleccionado está inactivo",
      });
    }
    if (isCpanelBridgeConfigured()) {
      if (!config.usuario && !config.remitente_correo) {
        return res.status(400).json({
          message: "La configuración de correo seleccionada está incompleta",
        });
      }
    } else if (
      !config.host ||
      !config.usuario ||
      !config.password ||
      !descifrarSecreto(config.password)
    ) {
      return res.status(400).json({
        message: "La configuración de correo seleccionada está incompleta",
      });
    }

    const { rows: plantillas } = await pool.query(
      `SELECT id, nombre, tipo, asunto, contenido_html,
              firma_imagen, firma_imagen_mime, firma_imagen_nombre
         FROM plantillas_correo
        WHERE id = $1`,
      [plantillaId]
    );
    const plantilla = plantillas[0];
    if (!plantilla) {
      return res.status(404).json({ message: "Plantilla de correo no encontrada" });
    }

    const { rows: empresas } = await pool.query(
      "SELECT folio, nombre_empresa FROM empresas WHERE folio = $1",
      [folioEmpresa]
    );
    const empresa = empresas[0];
    if (!empresa) {
      return res.status(404).json({ message: "Folio de empresa no encontrado" });
    }

    const { rows: pendientes } = await pool.query(
      `SELECT id, nombres_aspirante, apellidos_aspirante, correo_aspirante, folio
         FROM accesos
        WHERE correo_enviado = false
        ORDER BY id ASC`
    );

    const detalle = [];
    let enviados = 0;
    let fallidos = 0;
    let omitidos = 0;

    for (const acceso of pendientes) {
      const nombre = String(acceso.nombres_aspirante ?? "").trim();
      const correo = normalizarCorreo(acceso.correo_aspirante);
      const folioAcceso = String(acceso.folio ?? "").trim();

      if (!correo || !EMAIL_REGEX.test(correo)) {
        omitidos += 1;
        detalle.push({
          id: acceso.id,
          nombre,
          correo,
          folio: folioAcceso,
          estado: "omitido",
          motivo: "El registro no tiene un correo válido.",
        });
        continue;
      }

      const valores = {
        EtiquetaNombre: nombre,
        EtiquetaCorreo: correo,
        EtiquetaFolioEmpresa: String(empresa.folio ?? "").trim(),
        EtiquetaFolioAcceso: folioAcceso,
      };
      const asunto = reemplazarEtiquetas(plantilla.asunto, valores);
      let html = reemplazarEtiquetas(plantilla.contenido_html, valores);
      const attachments = [];

      if (plantilla.firma_imagen) {
        const cidFirma = `firma-globalcode-${acceso.id}-${Date.now()}`;
        const bloqueFirma = `<div style="margin-top:16px;"><img src="cid:${cidFirma}" alt="Firma" style="max-width:100%;height:auto;" /></div>`;
        html = insertarFirmaEnHtml(html, bloqueFirma);
        attachments.push({
          filename: plantilla.firma_imagen_nombre || "firma",
          content: plantilla.firma_imagen,
          contentType: plantilla.firma_imagen_mime || undefined,
          cid: cidFirma,
          contentDisposition: "inline",
        });
      }

      try {
        await enviarCorreo({
          to: correo,
          subject: asunto,
          html,
          attachments,
          configId: config.id,
        });
        await pool.query("UPDATE accesos SET correo_enviado = true WHERE id = $1", [acceso.id]);
        enviados += 1;
        detalle.push({
          id: acceso.id,
          nombre,
          correo,
          folio: folioAcceso,
          estado: "enviado",
        });
      } catch (error) {
        fallidos += 1;
        console.error(
          `[admin:procesarCorreoAutomatico] Error al enviar a ${correo}:`,
          error.message
        );
        detalle.push({
          id: acceso.id,
          nombre,
          correo,
          folio: folioAcceso,
          estado: "error",
          motivo: error.message || "No se pudo enviar el correo",
        });
      }
    }

    return res.json({
      total: pendientes.length,
      enviados,
      fallidos,
      omitidos,
      detalle,
    });
  } catch (error) {
    console.error("[admin:procesarCorreoAutomatico] Error:", error);
    return res.status(500).json({ message: "Error interno del servidor" });
  }
};
