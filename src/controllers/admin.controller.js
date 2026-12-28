import bcrypt from "bcryptjs";
import { pool } from "../db.js";
import { createAccessToken } from "../libs/jwt.js";
import { cookieOptionsFor, clearCookieOptions, ttlMsFor } from "../config.js";

const ADMIN_ROLES = ["admin", "superadmin"];

//#region Login de Administrador
export const loginAdmin = async (req, res) => {
  const { correoRegistro, password } = req.body;
  const remember = req.body.remember !== false;

  try {
    const result = await pool.query(
      "SELECT idusuario, nombres, apellidos, correoregistro, password, rol, token_version FROM usuarios WHERE correoregistro=$1",
      [correoRegistro]
    );

    if (result.rows.length === 0) {
      return res.status(400).json({ message: "Credenciales inválidas" });
    }

    const admin = result.rows[0];

    if (!ADMIN_ROLES.includes(admin.rol)) {
      return res
        .status(403)
        .json({ message: "Esta cuenta no tiene rol de administrador" });
    }

    const validPassword = await bcrypt.compare(password, admin.password);
    if (!validPassword) {
      return res.status(400).json({ message: "Credenciales inválidas" });
    }

    const token = await createAccessToken(
      {
        id: admin.idusuario,
        correoRegistro: admin.correoregistro,
        rol: admin.rol,
        version: admin.token_version,
        remember,
      },
      ttlMsFor(remember)
    );

    res.cookie("admin_token", token, cookieOptionsFor(remember));
    return res.json({
      id: admin.idusuario,
      nombres: admin.nombres,
      apellidos: admin.apellidos,
      correoRegistro: admin.correoregistro,
      rol: admin.rol,
    });
  } catch (error) {
    console.error("[admin:loginAdmin] Error:", error);
    return res.status(500).json({ message: "Error interno del servidor" });
  }
};
//#endregion

//#region Logout de Administrador
export const logoutAdmin = (req, res) => {
  res.clearCookie("admin_token", clearCookieOptions);
  return res.sendStatus(200);
};
//#endregion

//#region Verificación de Sesión de Administrador
export const verifyAdmin = (req, res) => {
  return res.json(req.admin);
};
//#endregion

//#region Listar Usuarios Registrados
export const listarUsuarios = async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT u.idusuario, u.nombres, u.apellidos, u.correoregistro, u.rol,
              u.test_enviado, u.perfiles_habilitado, u.creado_en,
              (
                SELECT COUNT(DISTINCT p.tipo)
                FROM proyectos p
                WHERE p.idusuario = u.idusuario
                  AND p.tipo IN ('backend', 'bd', 'readme')
                  AND p.contenido IS NOT NULL
                  AND octet_length(p.contenido) > 0
              ) >= 3 AS archivos_completos,
              p.creado_en AS plan_adquirido_en,
              p.monto AS plan_monto,
              COALESCE(
                p.metadata->>'tipo',
                CASE WHEN p.stripe_subscription_id IS NOT NULL THEN 'ilimitado' END
              ) AS plan_tipo
       FROM usuarios u
       LEFT JOIN LATERAL (
         SELECT creado_en, monto, metadata, stripe_subscription_id
         FROM pagos
         WHERE idusuario = u.idusuario
           AND estado = 'paid'
         ORDER BY creado_en DESC, idpago DESC
         LIMIT 1
       ) p ON true
       WHERE u.rol IS NULL OR u.rol NOT IN ('admin', 'superadmin')
       ORDER BY u.creado_en DESC, u.idusuario DESC`
    );

    return res.json(result.rows);
  } catch (error) {
    console.error("[admin:listarUsuarios] Error:", error);
    return res.status(500).json({ message: "Error interno del servidor" });
  }
};
//#endregion

//#region Listar Eventos de Pago (Adquisiciones de Planes)
export const listarEventosPago = async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT p.idpago,
              p.idusuario,
              p.monto,
              COALESCE(p.moneda, 'MXN') AS moneda,
              p.estado,
              p.creado_en AS pago_en,
              COALESCE(
                p.metadata->>'tipo',
                CASE WHEN p.stripe_subscription_id IS NOT NULL THEN 'ilimitado' ELSE 'unico' END
              ) AS plan_tipo,
              u.nombres,
              u.apellidos,
              u.correoregistro,
              u.creado_en AS usuario_registrado_en,
              (
                SELECT COUNT(DISTINCT pr.tipo)
                FROM proyectos pr
                WHERE pr.idusuario = u.idusuario
                  AND pr.tipo IN ('backend', 'bd', 'readme')
                  AND pr.contenido IS NOT NULL
                  AND octet_length(pr.contenido) > 0
              ) >= 3 AS archivos_completos
         FROM pagos p
         INNER JOIN usuarios u ON u.idusuario = p.idusuario
        WHERE p.estado = 'paid'
          AND (u.rol IS NULL OR u.rol NOT IN ('admin', 'superadmin'))
        ORDER BY p.creado_en DESC, p.idpago DESC`
    );

    return res.json(result.rows);
  } catch (error) {
    console.error("[admin:listarEventosPago] Error:", error);
    return res.status(500).json({ message: "Error interno del servidor" });
  }
};
//#endregion

//#region Eliminar Usuario Registrado
export const eliminarUsuario = async (req, res) => {
  const id = Number(req.params.id);

  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ message: "Identificador de usuario no válido" });
  }

  if (id === req.admin.id) {
    return res.status(403).json({ message: "No puedes eliminar tu propia cuenta" });
  }

  try {
    const result = await pool.query(
      `DELETE FROM usuarios
       WHERE idusuario=$1 AND (rol IS NULL OR rol NOT IN ('admin', 'superadmin'))
       RETURNING idusuario`,
      [id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ message: "Usuario no encontrado" });
    }

    return res.json({ message: "Usuario eliminado correctamente" });
  } catch (error) {
    console.error("[admin:eliminarUsuario] Error:", error);
    return res.status(500).json({ message: "Error interno del servidor" });
  }
};
//#endregion

//#region Habilitar Sección "Documentación & Perfiles"
export const actualizarPerfilesHabilitado = async (req, res) => {
  const id = Number(req.params.id);
  const { habilitado } = req.body;

  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ message: "Identificador de usuario no válido" });
  }

  if (typeof habilitado !== "boolean") {
    return res.status(400).json({ message: "Debes indicar si la sección se habilita o no" });
  }

  try {
    const usuario = await pool.query(
      `SELECT u.idusuario,
              (
                SELECT COUNT(DISTINCT p.tipo)
                FROM proyectos p
                WHERE p.idusuario = u.idusuario
                  AND p.tipo IN ('backend', 'bd', 'readme')
                  AND p.contenido IS NOT NULL
                  AND octet_length(p.contenido) > 0
              ) >= 3 AS archivos_completos
         FROM usuarios u
        WHERE u.idusuario = $1
          AND (u.rol IS NULL OR u.rol NOT IN ('admin', 'superadmin'))`,
      [id]
    );

    if (usuario.rows.length === 0) {
      return res.status(404).json({ message: "Usuario no encontrado" });
    }

    if (habilitado && !usuario.rows[0].archivos_completos) {
      return res.status(409).json({
        code: "ARCHIVOS_INCOMPLETOS",
        message:
          "Solo se puede habilitar Documentación & Perfiles cuando el usuario tiene los archivos recibidos.",
      });
    }

    const result = await pool.query(
      `UPDATE usuarios
          SET perfiles_habilitado = $1
        WHERE idusuario = $2
        RETURNING idusuario, perfiles_habilitado`,
      [habilitado, id]
    );

    return res.json(result.rows[0]);
  } catch (error) {
    console.error("[admin:actualizarPerfilesHabilitado] Error:", error);
    return res.status(500).json({ message: "Error interno del servidor" });
  }
};
//#endregion

//#region Listar Cuentas de Administración
export const listarAdmins = async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT idusuario, nombres, apellidos, correoregistro, rol, creado_en
       FROM usuarios
       WHERE rol = 'admin' OR rol = 'superadmin'
       ORDER BY rol DESC, creado_en DESC, idusuario DESC`
    );

    return res.json(result.rows);
  } catch (error) {
    console.error("[admin:listarAdmins] Error:", error);
    return res.status(500).json({ message: "Error interno del servidor" });
  }
};
//#endregion

//#region Crear Cuenta de Administración
export const crearAdmin = async (req, res) => {
  const { nombres, apellidos, correoRegistro, password } = req.body;

  try {
    const exists = await pool.query(
      "SELECT idusuario FROM usuarios WHERE correoregistro=$1",
      [correoRegistro]
    );

    if (exists.rows.length > 0) {
      return res
        .status(409)
        .json({ message: "El correo ingresado ya está registrado" });
    }

    const passwordCrypted = await bcrypt.hash(password, 10);

    const result = await pool.query(
      `INSERT INTO usuarios (nombres, apellidos, correoregistro, password, rol)
       VALUES ($1, $2, $3, $4, 'admin')
       RETURNING idusuario, nombres, apellidos, correoregistro, rol, creado_en`,
      [nombres || null, apellidos || null, correoRegistro, passwordCrypted]
    );

    return res.status(201).json(result.rows[0]);
  } catch (error) {
    if (error?.code === "23505") {
      return res
        .status(409)
        .json({ message: "El correo ingresado ya está registrado" });
    }
    console.error("[admin:crearAdmin] Error:", error);
    return res.status(500).json({ message: "Error interno del servidor" });
  }
};
//#endregion
