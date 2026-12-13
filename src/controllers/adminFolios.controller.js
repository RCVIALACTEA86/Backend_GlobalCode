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
      `SELECT id, nombres_aspirante, apellidos_aspirante, correo_aspirante, folio, fecha, estatus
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

  try {
    const accesoExistente = await buscarAccesoPorCorreo(correo);
    if (accesoExistente) {
      return respuestaCorreoAsignado(res, correo, accesoExistente.folio);
    }

    const { rows } = await pool.query(
      `INSERT INTO accesos (nombres_aspirante, apellidos_aspirante, correo_aspirante, folio, estatus)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id, nombres_aspirante, apellidos_aspirante, correo_aspirante, folio, fecha, estatus`,
      [nombres_aspirante, apellidos_aspirante, correo, folio, estatus]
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
              estatus = $5
        WHERE id = $6
        RETURNING id, nombres_aspirante, apellidos_aspirante, correo_aspirante, folio, fecha, estatus`,
      [nombres_aspirante, apellidos_aspirante, correo, folio, estatus, id]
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
