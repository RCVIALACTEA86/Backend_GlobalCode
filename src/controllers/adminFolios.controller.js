import { pool } from "../db.js";

const normalizarFolio = (value) =>
  String(value ?? "")
    .trim()
    .toUpperCase();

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
      `SELECT id, nombres_aspirante, apellidos_aspirante, folio, fecha, estatus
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
  const estatus = String(req.body.estatus ?? "activo").trim() || "activo";

  try {
    const { rows } = await pool.query(
      `INSERT INTO accesos (nombres_aspirante, apellidos_aspirante, folio, estatus)
       VALUES ($1, $2, $3, $4)
       RETURNING id, nombres_aspirante, apellidos_aspirante, folio, fecha, estatus`,
      [nombres_aspirante, apellidos_aspirante, folio, estatus]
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
