import bcrypt from "bcryptjs";
import { createAccessToken, verifyAccessToken } from "../libs/jwt.js";
import { cookieOptionsFor, clearCookieOptions, ttlMsFor } from "../config.js";
import { pool } from "../db.js";
import { renewSessionIfNeeded } from "../libs/session.js";

//#region Registrar Usuarios
export const register = async (req, res) => {
  const { nombres, apellidos, correoRegistro, password } = req.body;
  const remember = req.body.remember !== false;

  let client;

  try {
    client = await pool.connect();

    await client.query("BEGIN");

    const resultList = await client.query(
      "SELECT idusuario FROM usuarios WHERE correoRegistro=$1",
      [correoRegistro]
    );

    if (resultList.rows.length > 0) {
      await client.query("ROLLBACK");
      return res
        .status(409)
        .json({ message: "El correo ingresado ya esta en uso!!!" });
    }

    const passwordCrypted = await bcrypt.hash(password, 10);

    const result = await client.query(
      "INSERT INTO usuarios(nombres, apellidos, correoRegistro, password) VALUES ($1, $2, $3, $4) RETURNING idUsuario, token_version",
      [nombres, apellidos, correoRegistro, passwordCrypted]
    );

    const idUsuario = result.rows[0].idusuario;

    await client.query("COMMIT");

    const token = await createAccessToken(
      {
        id: idUsuario,
        correoRegistro,
        version: result.rows[0].token_version,
        remember,
      },
      ttlMsFor(remember)
    );

    res.cookie("token", token, cookieOptionsFor(remember));
    return res.json({
      id: idUsuario,
      nombres,
      apellidos,
      correoRegistro,
      perfilesHabilitado: false,
    });
  } catch (error) {
    await client?.query("ROLLBACK").catch(() => {});
    if (error?.code === "23505") {
      return res
        .status(409)
        .json({ message: "El correo ingresado ya esta en uso!!!" });
    }
    console.error("[auth:register] Error:", error);
    return res.status(500).json({ message: "Error interno del servidor" });
  } finally {
    client?.release();
  }
};
//#endregion

//#region Logueo de Usuario
export const login = async (req, res) => {
  const { correoRegistro, password } = req.body;
  const remember = req.body.remember !== false;

  try {
    const result = await pool.query(
      "SELECT idusuario, nombres, apellidos, correoregistro, password, token_version, perfiles_habilitado FROM usuarios WHERE correoRegistro=$1",
      [correoRegistro]
    );

    if (result.rows.length === 0) {
      return res.status(400).json({ message: "Usuario no encontrado!!" });
    }

    const validPassword = await bcrypt.compare(
      password,
      result.rows[0].password
    );
    if (!validPassword) {
      return res.status(400).json({ message: "Contraseña inválida!!" });
    }

    const token = await createAccessToken(
      {
        id: result.rows[0].idusuario,
        correoRegistro: result.rows[0].correoregistro,
        version: result.rows[0].token_version,
        remember,
      },
      ttlMsFor(remember)
    );

    res.cookie("token", token, cookieOptionsFor(remember));
    return res.json({
      id: result.rows[0].idusuario,
      nombres: result.rows[0].nombres,
      apellidos: result.rows[0].apellidos,
      correoRegistro: result.rows[0].correoregistro,
      perfilesHabilitado: Boolean(result.rows[0].perfiles_habilitado),
    });
  } catch (error) {
    console.error("[auth:login] Error:", error);
    return res.status(500).json({ message: "Error interno del servidor" });
  }
};
//#endregion

//#region Logout
export const logout = (req, res) => {
  res.clearCookie("token", clearCookieOptions);
  console.log("El usuario ha terminado la sesión!!");
  return res.sendStatus(200);
};
//#endregion

//#region Verificación del Token
export const verifyToken = async (req, res) => {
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
      "SELECT idusuario, nombres, apellidos, correoregistro, token_version, perfiles_habilitado FROM usuarios WHERE idUsuario=$1",
      [user.id]
    );

    if (
      result.rows.length === 0 ||
      (user.version ?? 0) !== result.rows[0].token_version
    ) {
      return res.status(401).json({ message: "No Autorizado" });
    }

    await renewSessionIfNeeded(user, res);

    return res.json({
      id: result.rows[0].idusuario,
      nombres: result.rows[0].nombres,
      apellidos: result.rows[0].apellidos,
      correoRegistro: result.rows[0].correoregistro,
      perfilesHabilitado: Boolean(result.rows[0].perfiles_habilitado),
      mensaje: "Validación-Token: OK!!",
    });
  } catch (error) {
    console.error("[auth:verifyToken] Error:", error);
    return res.status(500).json({ message: "Error interno del servidor" });
  }
};
//#endregion
