import ExcelJS from "exceljs";
import { randomInt } from "node:crypto";
import { pool } from "../db.js";

const normalizarFolio = (value) =>
  String(value ?? "")
    .trim()
    .toUpperCase();

const normalizarCorreo = (value) =>
  value ? String(value).trim().toLowerCase() : null;

// Un mismo correo no puede tener más de un folio de acceso asignado.
const buscarAccesoPorCorreo = async (correo, excluirId = null) => {
  if (!correo) return null;
  const params = [correo];
  let sql = "SELECT folio FROM accesos WHERE lower(correo_aspirante) = lower($1)";
  if (excluirId != null) {
    params.push(excluirId);
    sql += " AND id <> $2";
  }
  sql += " LIMIT 1";
  const { rows } = await pool.query(sql, params);
  return rows[0] ?? null;
};

const respuestaCorreoAsignado = (res, correo, folio) =>
  res.status(409).json({
    code: "CORREO_YA_ASIGNADO",
    message: `El correo ${correo} ya está asignado al folio ${String(folio).trim()}. Un usuario solo puede tener un folio de acceso.`,
  });

//#region Folios de Empresa
export const listarFoliosEmpresas = async (req, res) => {
  try {
    const { rows } = await pool.query(
      `SELECT folio, nombre_empresa, tipo_empresa, estatus, creado_en
         FROM empresas
        ORDER BY creado_en DESC, folio ASC`
    );
    return res.json(rows);
  } catch (error) {
    console.error("[admin:listarFoliosEmpresas] Error:", error);
    return res.status(500).json({ message: "Error interno del servidor" });
  }
};

export const crearFolioEmpresa = async (req, res) => {
  const folio = normalizarFolio(req.body.folio);
  const { nombre_empresa, tipo_empresa } = req.body;
  const estatus = String(req.body.estatus ?? "activo").trim() || "activo";

  try {
    const { rows } = await pool.query(
      `INSERT INTO empresas (folio, nombre_empresa, tipo_empresa, estatus)
       VALUES ($1, $2, $3, $4)
       RETURNING folio, nombre_empresa, tipo_empresa, estatus, creado_en`,
      [folio, nombre_empresa, tipo_empresa, estatus]
    );
    return res.status(201).json(rows[0]);
  } catch (error) {
    if (error?.code === "23505") {
      return res.status(409).json({ message: "El folio de empresa ya existe" });
    }
    console.error("[admin:crearFolioEmpresa] Error:", error);
    return res.status(500).json({ message: "Error interno del servidor" });
  }
};

export const actualizarFolioEmpresa = async (req, res) => {
  const folioOriginal = normalizarFolio(req.params.folio);
  const folio = normalizarFolio(req.body.folio);
  const { nombre_empresa, tipo_empresa } = req.body;
  const estatus = String(req.body.estatus ?? "activo").trim() || "activo";

  try {
    const { rows } = await pool.query(
      `UPDATE empresas
          SET folio = $1, nombre_empresa = $2, tipo_empresa = $3, estatus = $4
        WHERE folio = $5
        RETURNING folio, nombre_empresa, tipo_empresa, estatus, creado_en`,
      [folio, nombre_empresa, tipo_empresa, estatus, folioOriginal]
    );
    if (rows.length === 0) {
      return res.status(404).json({ message: "Folio de empresa no encontrado" });
    }
    return res.json(rows[0]);
  } catch (error) {
    if (error?.code === "23505") {
      return res.status(409).json({ message: "El folio de empresa ya existe" });
    }
    console.error("[admin:actualizarFolioEmpresa] Error:", error);
    return res.status(500).json({ message: "Error interno del servidor" });
  }
};

export const eliminarFolioEmpresa = async (req, res) => {
  const folio = normalizarFolio(req.params.folio);
  try {
    const { rows } = await pool.query(
      "DELETE FROM empresas WHERE folio = $1 RETURNING folio",
      [folio]
    );
    if (rows.length === 0) {
      return res.status(404).json({ message: "Folio de empresa no encontrado" });
    }
    return res.json({ message: "Folio de empresa eliminado", folio: rows[0].folio });
  } catch (error) {
    console.error("[admin:eliminarFolioEmpresa] Error:", error);
    return res.status(500).json({ message: "Error interno del servidor" });
  }
};
//#endregion

//#region Folios de Acceso
export const listarFoliosAccesos = async (req, res) => {
  try {
    const { rows } = await pool.query(
      `SELECT id, nombres_aspirante, apellidos_aspirante, correo_aspirante, folio, fecha, estatus, correo_enviado
         FROM accesos
        ORDER BY fecha DESC, id DESC`
    );
    return res.json(rows);
  } catch (error) {
    console.error("[admin:listarFoliosAccesos] Error:", error);
    return res.status(500).json({ message: "Error interno del servidor" });
  }
};

export const crearFolioAcceso = async (req, res) => {
  const folio = normalizarFolio(req.body.folio);
  const { nombres_aspirante, apellidos_aspirante } = req.body;
  const correo = normalizarCorreo(req.body.correo);
  const estatus = String(req.body.estatus ?? "activo").trim() || "activo";
  const correoEnviado = req.body.correo_enviado === true;

  try {
    const accesoExistente = await buscarAccesoPorCorreo(correo);
    if (accesoExistente) {
      return respuestaCorreoAsignado(res, correo, accesoExistente.folio);
    }

    const { rows } = await pool.query(
      `INSERT INTO accesos (nombres_aspirante, apellidos_aspirante, correo_aspirante, folio, estatus, correo_enviado)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING id, nombres_aspirante, apellidos_aspirante, correo_aspirante, folio, fecha, estatus, correo_enviado`,
      [nombres_aspirante, apellidos_aspirante, correo, folio, estatus, correoEnviado]
    );
    return res.status(201).json(rows[0]);
  } catch (error) {
    if (error?.code === "23505") {
      return res.status(409).json({ message: "El folio de acceso ya existe" });
    }
    console.error("[admin:crearFolioAcceso] Error:", error);
    return res.status(500).json({ message: "Error interno del servidor" });
  }
};

export const actualizarFolioAcceso = async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ message: "Identificador no válido" });
  }

  const folio = normalizarFolio(req.body.folio);
  const { nombres_aspirante, apellidos_aspirante } = req.body;
  const correo = normalizarCorreo(req.body.correo);
  const estatus = String(req.body.estatus ?? "activo").trim() || "activo";
  const correoEnviado =
    typeof req.body.correo_enviado === "boolean" ? req.body.correo_enviado : null;

  try {
    const accesoExistente = await buscarAccesoPorCorreo(correo, id);
    if (accesoExistente) {
      return respuestaCorreoAsignado(res, correo, accesoExistente.folio);
    }

    const { rows } = await pool.query(
      `UPDATE accesos
          SET nombres_aspirante = $1,
              apellidos_aspirante = $2,
              correo_aspirante = $3,
              folio = $4,
              estatus = $5,
              correo_enviado = COALESCE($6, correo_enviado)
        WHERE id = $7
        RETURNING id, nombres_aspirante, apellidos_aspirante, correo_aspirante, folio, fecha, estatus, correo_enviado`,
      [nombres_aspirante, apellidos_aspirante, correo, folio, estatus, correoEnviado, id]
    );
    if (rows.length === 0) {
      return res.status(404).json({ message: "Folio de acceso no encontrado" });
    }
    return res.json(rows[0]);
  } catch (error) {
    if (error?.code === "23505") {
      return res.status(409).json({ message: "El folio de acceso ya existe" });
    }
    console.error("[admin:actualizarFolioAcceso] Error:", error);
    return res.status(500).json({ message: "Error interno del servidor" });
  }
};

export const eliminarFolioAcceso = async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ message: "Identificador no válido" });
  }

  try {
    const { rows } = await pool.query(
      "DELETE FROM accesos WHERE id = $1 RETURNING id, folio",
      [id]
    );
    if (rows.length === 0) {
      return res.status(404).json({ message: "Folio de acceso no encontrado" });
    }
    return res.json({ message: "Folio de acceso eliminado", id: rows[0].id });
  } catch (error) {
    console.error("[admin:eliminarFolioAcceso] Error:", error);
    return res.status(500).json({ message: "Error interno del servidor" });
  }
};
//#endregion

//#region Importación de Folios de Acceso
const MAX_FILAS_IMPORTACION = 1000;
const MAX_NOMBRE = 255;
const MAX_CORREO = 180;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const LETRAS_FOLIO = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
const NUMEROS_FOLIO = "0123456789";
const ALFANUM_FOLIO = LETRAS_FOLIO + NUMEROS_FOLIO;

const normalizarEncabezado = (value) =>
  String(value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase();

const textoCelda = (cell) => {
  if (!cell) return "";
  if (typeof cell.text === "string" && cell.text.trim() !== "") {
    return cell.text.trim();
  }
  const value = cell.value;
  if (value == null) return "";
  if (typeof value === "object") {
    if (Array.isArray(value.richText)) {
      return value.richText
        .map((part) => part.text ?? "")
        .join("")
        .trim();
    }
    if (typeof value.text === "string") return value.text.trim();
    if (value.result != null) return String(value.result).trim();
  }
  return String(value).trim();
};

const caracterAleatorio = (alfabeto) => alfabeto[randomInt(alfabeto.length)];

const generarFolioDisponible = (usados) => {
  for (let intento = 0; intento < 1000; intento += 1) {
    const chars = [caracterAleatorio(LETRAS_FOLIO), caracterAleatorio(NUMEROS_FOLIO)];
    while (chars.length < 12) {
      chars.push(caracterAleatorio(ALFANUM_FOLIO));
    }
    for (let i = chars.length - 1; i > 0; i -= 1) {
      const j = randomInt(i + 1);
      [chars[i], chars[j]] = [chars[j], chars[i]];
    }
    const folio = chars.join("");
    if (!usados.has(folio)) {
      usados.add(folio);
      return folio;
    }
  }
  return null;
};

export const importarFoliosAcceso = async (req, res) => {
  if (!req.file) {
    return res.status(400).json({ message: "Selecciona un archivo Excel (.xlsx) para importar" });
  }

  let worksheet;
  try {
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(req.file.buffer);
    worksheet = workbook.worksheets[0];
  } catch (error) {
    console.error("[admin:importarFoliosAcceso] Error al leer Excel:", error);
    return res.status(400).json({
      message: "No se pudo leer el archivo Excel. Verifica que sea un archivo .xlsx válido",
    });
  }

  if (!worksheet) {
    return res.status(400).json({ message: "El archivo Excel no contiene hojas" });
  }

  const encabezado = worksheet.getRow(1);
  const encabezados = [1, 2, 3].map((columna) =>
    normalizarEncabezado(textoCelda(encabezado.getCell(columna)))
  );
  if (
    encabezados[0] !== "nombre" ||
    encabezados[1] !== "apellidos" ||
    encabezados[2] !== "correo"
  ) {
    return res.status(400).json({
      message:
        "El formato del archivo no es válido. La primera fila debe contener: Nombre, Apellidos y Correo.",
    });
  }

  const filas = [];
  worksheet.eachRow({ includeEmpty: false }, (row, numeroFila) => {
    if (numeroFila === 1) return;
    const nombre = textoCelda(row.getCell(1));
    const apellidos = textoCelda(row.getCell(2));
    const correoTexto = textoCelda(row.getCell(3));
    if (!nombre && !apellidos && !correoTexto) return;
    filas.push({
      fila: numeroFila,
      nombre,
      apellidos,
      correo: correoTexto.trim().toLowerCase(),
    });
  });

  if (filas.length === 0) {
    return res.status(400).json({ message: "El archivo Excel no contiene registros para importar" });
  }
  if (filas.length > MAX_FILAS_IMPORTACION) {
    return res
      .status(400)
      .json({ message: `El archivo supera el límite de ${MAX_FILAS_IMPORTACION} registros` });
  }

  try {
    const [accesosRes, foliosRes] = await Promise.all([
      pool.query("SELECT folio, correo_aspirante FROM accesos WHERE correo_aspirante IS NOT NULL"),
      pool.query("SELECT folio FROM empresas UNION SELECT folio FROM accesos"),
    ]);

    const correosExistentes = new Map();
    for (const acceso of accesosRes.rows) {
      const correo = normalizarCorreo(acceso.correo_aspirante);
      if (correo) correosExistentes.set(correo, String(acceso.folio ?? "").trim());
    }

    const foliosUsados = new Set(foliosRes.rows.map((row) => String(row.folio ?? "").trim()));
    const correosArchivo = new Map();
    const detalle = [];
    let creados = 0;
    let omitidos = 0;
    let errores = 0;

    for (const fila of filas) {
      const problemas = [];
      if (!fila.nombre) problemas.push("El nombre es requerido.");
      else if (fila.nombre.length > MAX_NOMBRE) {
        problemas.push(`El nombre supera los ${MAX_NOMBRE} caracteres.`);
      }
      if (!fila.apellidos) problemas.push("Los apellidos son requeridos.");
      else if (fila.apellidos.length > MAX_NOMBRE) {
        problemas.push(`Los apellidos superan los ${MAX_NOMBRE} caracteres.`);
      }
      if (!fila.correo) problemas.push("El correo es requerido.");
      else if (fila.correo.length > MAX_CORREO) {
        problemas.push(`El correo supera los ${MAX_CORREO} caracteres.`);
      } else if (!EMAIL_REGEX.test(fila.correo)) {
        problemas.push("El correo no es válido.");
      }

      if (problemas.length > 0) {
        errores += 1;
        detalle.push({
          fila: fila.fila,
          correo: fila.correo,
          estado: "error",
          motivo: problemas.join(" "),
        });
        continue;
      }

      if (correosArchivo.has(fila.correo)) {
        omitidos += 1;
        detalle.push({
          fila: fila.fila,
          correo: fila.correo,
          estado: "omitido",
          motivo: `El correo está duplicado en el archivo (fila ${correosArchivo.get(fila.correo)}).`,
        });
        continue;
      }

      if (correosExistentes.has(fila.correo)) {
        omitidos += 1;
        detalle.push({
          fila: fila.fila,
          correo: fila.correo,
          estado: "omitido",
          motivo: `El correo ya está asignado al folio ${correosExistentes.get(fila.correo)}.`,
        });
        continue;
      }

      correosArchivo.set(fila.correo, fila.fila);

      let insertado = null;
      for (let intento = 0; intento < 5 && !insertado; intento += 1) {
        const folio = generarFolioDisponible(foliosUsados);
        if (!folio) break;
        try {
          const { rows } = await pool.query(
            `INSERT INTO accesos (nombres_aspirante, apellidos_aspirante, correo_aspirante, folio, estatus)
             VALUES ($1, $2, $3, $4, $5)
             RETURNING id, nombres_aspirante, apellidos_aspirante, correo_aspirante, folio, fecha, estatus, correo_enviado`,
            [fila.nombre, fila.apellidos, fila.correo, folio, "activo"]
          );
          insertado = rows[0];
        } catch (error) {
          if (error?.code !== "23505") throw error;
        }
      }

      if (!insertado) {
        errores += 1;
        detalle.push({
          fila: fila.fila,
          correo: fila.correo,
          estado: "error",
          motivo: "No se pudo generar un folio único para el registro.",
        });
        continue;
      }

      creados += 1;
      correosExistentes.set(fila.correo, String(insertado.folio ?? "").trim());
      detalle.push({
        fila: fila.fila,
        correo: fila.correo,
        folio: String(insertado.folio ?? "").trim(),
        estado: "creado",
      });
    }

    return res.json({
      total: filas.length,
      creados,
      omitidos,
      errores,
      detalle,
    });
  } catch (error) {
    console.error("[admin:importarFoliosAcceso] Error:", error);
    return res.status(500).json({ message: "Error interno del servidor" });
  }
};
//#endregion
