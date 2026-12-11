import { pool } from "../db.js";

const FOLIO_REGEX = /^(?=.*[A-Z])(?=.*\d)[A-Z0-9]{12}$/;

export const validarFolioEmpresa = async (req, res) => {
  try {
    const folio = String(req.params.folio ?? "")
      .trim()
      .toUpperCase();

    if (!FOLIO_REGEX.test(folio)) {
      return res.status(400).json({
        message:
          "El Folio de Empresa debe tener 12 caracteres (letras mayúsculas y números)",
      });
    }

    const { rows } = await pool.query(
      "SELECT folio, nombre_empresa, tipo_empresa, estatus FROM empresas WHERE folio = $1",
      [folio]
    );

    if (rows.length === 0) {
      return res.status(404).json({ message: "Folio de Empresa no válido" });
    }

    const empresa = rows[0];
    if (String(empresa.estatus).trim().toLowerCase() !== "activo") {
      return res.status(403).json({ message: "El Folio de Empresa no está activo" });
    }

    return res.json(empresa);
  } catch (error) {
    console.error("[empresas:validarFolio] Error:", error);
    return res.status(500).json({ message: "Error interno del servidor" });
  }
};
