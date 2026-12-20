import { pool } from "../db.js";

const CAMPOS_PLANTILLA = `id, nombre, tipo, asunto, contenido_html, creado_en, actualizado_en,
  (firma_imagen IS NOT NULL) AS tiene_firma,
  firma_imagen_mime, firma_imagen_nombre, firma_imagen_tamano`;

const parseId = (value) => {
  const id = Number(value);
  return Number.isInteger(id) && id > 0 ? id : null;
};

const firmaValida = (buffer, mime) => {
  if (!buffer || buffer.length < 12) return false;
  const tipo = String(mime ?? "").toLowerCase();

  if (tipo === "image/png") {
    return (
      buffer[0] === 0x89 &&
      buffer[1] === 0x50 &&
      buffer[2] === 0x4e &&
      buffer[3] === 0x47 &&
      buffer[4] === 0x0d &&
      buffer[5] === 0x0a &&
      buffer[6] === 0x1a &&
      buffer[7] === 0x0a
    );
  }
  if (tipo === "image/jpeg" || tipo === "image/jpg") {
    return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  }
  if (tipo === "image/gif") {
    const cabecera = buffer.subarray(0, 6).toString("ascii");
    return cabecera === "GIF87a" || cabecera === "GIF89a";
  }
  if (tipo === "image/webp") {
    return (
      buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
      buffer.subarray(8, 12).toString("ascii") === "WEBP"
    );
  }
  return false;
};

export const listarPlantillasCorreo = async (req, res) => {
  try {
    const { rows } = await pool.query(
      `SELECT ${CAMPOS_PLANTILLA}
         FROM plantillas_correo
        ORDER BY actualizado_en DESC, id DESC`
    );
    return res.json(rows);
  } catch (error) {
    console.error("[admin:listarPlantillasCorreo] Error:", error);
    return res.status(500).json({ message: "Error interno del servidor" });
  }
};

export const crearPlantillaCorreo = async (req, res) => {
  const { nombre, tipo, asunto, contenido_html } = req.body;

  try {
    const { rows } = await pool.query(
      `INSERT INTO plantillas_correo (nombre, tipo, asunto, contenido_html)
       VALUES ($1, $2, $3, $4)
       RETURNING ${CAMPOS_PLANTILLA}`,
      [nombre, tipo, asunto, contenido_html]
    );
    return res.status(201).json(rows[0]);
  } catch (error) {
    console.error("[admin:crearPlantillaCorreo] Error:", error);
    return res.status(500).json({ message: "Error interno del servidor" });
  }
};

export const actualizarPlantillaCorreo = async (req, res) => {
  const id = parseId(req.params.id);
  if (!id) {
    return res.status(400).json({ message: "Identificador no válido" });
  }

  const { nombre, tipo, asunto, contenido_html } = req.body;

  try {
    const { rows } = await pool.query(
      `UPDATE plantillas_correo
          SET nombre = $1,
              tipo = $2,
              asunto = $3,
              contenido_html = $4,
              actualizado_en = now()
        WHERE id = $5
        RETURNING ${CAMPOS_PLANTILLA}`,
      [nombre, tipo, asunto, contenido_html, id]
    );
    if (rows.length === 0) {
      return res.status(404).json({ message: "Plantilla de correo no encontrada" });
    }
    return res.json(rows[0]);
  } catch (error) {
    console.error("[admin:actualizarPlantillaCorreo] Error:", error);
    return res.status(500).json({ message: "Error interno del servidor" });
  }
};

export const eliminarPlantillaCorreo = async (req, res) => {
  const id = parseId(req.params.id);
  if (!id) {
    return res.status(400).json({ message: "Identificador no válido" });
  }

  try {
    const { rows } = await pool.query(
      "DELETE FROM plantillas_correo WHERE id = $1 RETURNING id",
      [id]
    );
    if (rows.length === 0) {
      return res.status(404).json({ message: "Plantilla de correo no encontrada" });
    }
    return res.json({ message: "Plantilla de correo eliminada", id: rows[0].id });
  } catch (error) {
    console.error("[admin:eliminarPlantillaCorreo] Error:", error);
    return res.status(500).json({ message: "Error interno del servidor" });
  }
};

export const subirFirmaPlantilla = async (req, res) => {
  const id = parseId(req.params.id);
  if (!id) {
    return res.status(400).json({ message: "Identificador no válido" });
  }
  if (!req.file) {
    return res.status(400).json({ message: "Selecciona una imagen de firma" });
  }
  if (!firmaValida(req.file.buffer, req.file.mimetype)) {
    return res.status(400).json({ message: "El archivo no es una imagen de firma válida" });
  }

  const mime = String(req.file.mimetype ?? "").toLowerCase();
  const mimeFinal = mime === "image/jpg" ? "image/jpeg" : mime;
  const nombreArchivo = String(req.file.originalname || "firma").slice(0, 255);

  try {
    const { rows } = await pool.query(
      `UPDATE plantillas_correo
          SET firma_imagen = $1,
              firma_imagen_mime = $2,
              firma_imagen_nombre = $3,
              firma_imagen_tamano = $4,
              actualizado_en = now()
        WHERE id = $5
        RETURNING ${CAMPOS_PLANTILLA}`,
      [req.file.buffer, mimeFinal, nombreArchivo, req.file.size, id]
    );
    if (rows.length === 0) {
      return res.status(404).json({ message: "Plantilla de correo no encontrada" });
    }
    return res.json(rows[0]);
  } catch (error) {
    console.error("[admin:subirFirmaPlantilla] Error:", error);
    return res.status(500).json({ message: "Error interno del servidor" });
  }
};

export const eliminarFirmaPlantilla = async (req, res) => {
  const id = parseId(req.params.id);
  if (!id) {
    return res.status(400).json({ message: "Identificador no válido" });
  }

  try {
    const { rows } = await pool.query(
      `UPDATE plantillas_correo
          SET firma_imagen = NULL,
              firma_imagen_mime = NULL,
              firma_imagen_nombre = NULL,
              firma_imagen_tamano = NULL,
              actualizado_en = now()
        WHERE id = $1
        RETURNING ${CAMPOS_PLANTILLA}`,
      [id]
    );
    if (rows.length === 0) {
      return res.status(404).json({ message: "Plantilla de correo no encontrada" });
    }
    return res.json(rows[0]);
  } catch (error) {
    console.error("[admin:eliminarFirmaPlantilla] Error:", error);
    return res.status(500).json({ message: "Error interno del servidor" });
  }
};

export const obtenerFirmaPlantilla = async (req, res) => {
  const id = parseId(req.params.id);
  if (!id) {
    return res.status(400).json({ message: "Identificador no válido" });
  }

  try {
    const { rows } = await pool.query(
      "SELECT firma_imagen, firma_imagen_mime FROM plantillas_correo WHERE id = $1",
      [id]
    );
    if (rows.length === 0) {
      return res.status(404).json({ message: "Plantilla de correo no encontrada" });
    }
    const firma = rows[0];
    if (!firma.firma_imagen) {
      return res.status(404).json({ message: "La plantilla no tiene firma" });
    }

    res.set("Content-Type", firma.firma_imagen_mime || "application/octet-stream");
    res.set("Cache-Control", "no-store");
    return res.send(firma.firma_imagen);
  } catch (error) {
    console.error("[admin:obtenerFirmaPlantilla] Error:", error);
    return res.status(500).json({ message: "Error interno del servidor" });
  }
};
