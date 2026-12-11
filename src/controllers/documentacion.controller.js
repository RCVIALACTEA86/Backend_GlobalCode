import { pool } from "../db.js";
import { loadAcceso } from "../libs/acceso.js";

// Registra la descarga de la documentación del test e inicia el contador de
// 120 h (5 días). El contador solo arranca la primera vez (COALESCE).
export const registrarDescargaDocumentacion = async (req, res) => {
  try {
    const { rows } = await pool.query(
      `UPDATE usuarios
          SET documentacion_descargada_en = COALESCE(documentacion_descargada_en, now())
        WHERE idusuario = $1
        RETURNING documentacion_descargada_en`,
      [req.user.id]
    );

    if (rows.length === 0) {
      return res.status(404).json({ message: "Usuario no encontrado!!" });
    }

    const acceso = await loadAcceso(req.user.id);

    return res.json({
      message: "Documentación registrada. Tienes 120 horas (5 días) para completar el proceso.",
      documentacionDescargadaEn: acceso.documentacionDescargadaEn,
      fechaLimite: acceso.fechaLimite,
      plazoVencido: acceso.plazoVencido,
      vigenciaHoras: acceso.vigenciaHoras,
    });
  } catch (error) {
    console.error("[documentacion:registrarDescarga] Error:", error);
    return res.status(500).json({ message: "Error interno del servidor" });
  }
};
