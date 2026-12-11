import { verifyAccessToken } from "../libs/jwt.js";
import { pool } from "../db.js";

const ADMIN_ROLES = ["admin", "superadmin"];

// Verifica la cookie de administrador y que la cuenta siga teniendo rol válido.
export const adminAuthRequired = async (req, res, next) => {
  const token = req.cookies?.admin_token;

  if (!token) return res.status(401).json({ message: "No autorizado" });

  let data;
  try {
    data = await verifyAccessToken(token);
  } catch {
    return res.status(401).json({ message: "No autorizado" });
  }

  try {
    const result = await pool.query(
      "SELECT idusuario, nombres, apellidos, correoregistro, rol, token_version FROM usuarios WHERE idusuario=$1",
      [data.id]
    );

    const admin = result.rows[0];

    if (
      !admin ||
      !ADMIN_ROLES.includes(admin.rol) ||
      (data.version ?? 0) !== admin.token_version
    ) {
      return res.status(401).json({ message: "No autorizado" });
    }

    req.admin = {
      id: admin.idusuario,
      nombres: admin.nombres,
      apellidos: admin.apellidos,
      correoRegistro: admin.correoregistro,
      rol: admin.rol,
    };

    next();
  } catch (error) {
    console.error("[admin:adminAuthRequired] Error:", error);
    return res.status(500).json({ message: "Error interno del servidor" });
  }
};

// Restringe acciones sensibles únicamente al superadministrador.
export const superadminRequired = (req, res, next) => {
  if (req.admin?.rol !== "superadmin") {
    return res
      .status(403)
      .json({ message: "Solo el superadministrador puede realizar esta acción" });
  }

  next();
};
