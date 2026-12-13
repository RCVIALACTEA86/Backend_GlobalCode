import { pool } from "../db.js";

const FOLIO_REGEX = /^(?=.*[A-Z])(?=.*\d)[A-Z0-9]{12}$/;

export const validarFolioAcceso = async (req, res) => {
  try {
    const folio = String(req.params.folio ?? "")
      .trim()
      .toUpperCase();

    if (!FOLIO_REGEX.test(folio)) {
      return res.status(400).json({
        message:
          "El Folio de Acceso debe tener 12 caracteres (letras mayúsculas y números)",
      });
    }

    const { rows } = await pool.query(
      `SELECT id, nombres_aspirante, apellidos_aspirante, correo_aspirante, folio, fecha, estatus
         FROM accesos WHERE folio = $1`,
      [folio]
    );

    if (rows.length === 0) {
      return res.status(404).json({ message: "Folio de Acceso no válido" });
    }

    const acceso = rows[0];
    if (String(acceso.estatus).trim().toLowerCase() !== "activo") {
      return res.status(403).json({
        code: "FOLIO_ACCESO_CADUCADO",
        message: "El Folio de Acceso ha caducado, imposible enviar petición de Test.",
      });
    }

    const correoUsuario = String(req.user?.correoRegistro ?? "")
      .trim()
      .toLowerCase();
    const correoAspirante = String(acceso.correo_aspirante ?? "")
      .trim()
      .toLowerCase();
    if (!correoAspirante || correoAspirante !== correoUsuario) {
      return res.status(403).json({
        code: "FOLIO_ACCESO_AJENO",
        message: "El Folio de Acceso no corresponde a tu cuenta.",
      });
    }

    return res.json(acceso);
  } catch (error) {
    console.error("[accesos:validarFolio] Error:", error);
    return res.status(500).json({ message: "Error interno del servidor" });
  }
};
