import { verifyAccessToken } from "../libs/jwt.js";
import { renewSessionIfNeeded } from "../libs/session.js";
import { pool } from "../db.js";

export const authRequired = async (req, res, next) => {
  const { token } = req.cookies;

  if (!token) return res.status(401).json({ message: "No Autorizado" });

  let user;
  try {
    user = await verifyAccessToken(token);
  } catch {
    return res.status(401).json({ message: "No Autorizado" });
  }

  try {
    const result = await pool.query(
      "SELECT token_version FROM usuarios WHERE idUsuario=$1",
      [user.id]
    );

    // Rechaza tokens de sesiones invalidadas (p. ej. tras cambiar la contraseña).
    if (
      result.rows.length === 0 ||
      (user.version ?? 0) !== result.rows[0].token_version
    ) {
      return res.status(401).json({ message: "No Autorizado" });
    }

    // Extiende la sesión "Recordarme" si está por expirar.
    await renewSessionIfNeeded(user, res);

    req.user = user;
    next();
  } catch (error) {
    console.error("[auth:authRequired] Error:", error);
    return res.status(500).json({ message: "Error interno del servidor" });
  }
};
