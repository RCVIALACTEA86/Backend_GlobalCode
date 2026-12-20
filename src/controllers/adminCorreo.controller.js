import { pool } from "../db.js";
import {
  cifrarSecreto,
  descifrarSecreto,
  loadCorreoConfig,
  listarCorreosConfig,
  configPublica,
  crearTransportador,
  isCpanelBridgeConfigured,
  probarPuenteCorreo,
} from "../libs/mailer.js";

const parseId = (value) => {
  const id = Number(value);
  return Number.isInteger(id) && id > 0 ? id : null;
};

//#region Listar Configuraciones de Correo
export const listarConfigCorreo = async (req, res) => {
  try {
    const rows = await listarCorreosConfig();
    return res.json(rows.map(configPublica));
  } catch (error) {
    console.error("[admin:listarConfigCorreo] Error:", error);
    return res.status(500).json({ message: "Error interno del servidor" });
  }
};
//#endregion

//#region Crear Configuración de Correo
export const crearConfigCorreo = async (req, res) => {
  const {
    activo,
    host,
    puerto,
    seguro,
    usuario,
    password,
    remitente_nombre,
    remitente_correo,
  } = req.body;

  const nuevaPassword = typeof password === "string" ? password : "";
  if (!nuevaPassword) {
    return res.status(400).json({ message: "La contraseña del correo es requerida" });
  }

  try {
    const { rows: existentes } = await pool.query("SELECT id FROM correo_config LIMIT 1");
    const predeterminado = existentes.length === 0;

    const result = await pool.query(
      `INSERT INTO correo_config
         (activo, predeterminado, host, puerto, seguro, usuario, password,
          remitente_nombre, remitente_correo, actualizado_en)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, now())
       RETURNING *`,
      [
        activo !== false,
        predeterminado,
        host,
        puerto,
        seguro !== false,
        usuario,
        cifrarSecreto(nuevaPassword),
        remitente_nombre || "",
        remitente_correo || usuario,
      ]
    );

    return res.status(201).json(configPublica(result.rows[0]));
  } catch (error) {
    console.error("[admin:crearConfigCorreo] Error:", error);
    return res.status(500).json({ message: "Error interno del servidor" });
  }
};
//#endregion

//#region Actualizar Configuración de Correo
export const actualizarConfigCorreo = async (req, res) => {
  const id = parseId(req.params.id);
  if (!id) {
    return res.status(400).json({ message: "Identificador no válido" });
  }

  const {
    activo,
    host,
    puerto,
    seguro,
    usuario,
    password,
    remitente_nombre,
    remitente_correo,
  } = req.body;

  try {
    const actual = await loadCorreoConfig(id);
    if (!actual) {
      return res.status(404).json({ message: "Configuración de correo no encontrada" });
    }

    const passwordActual = actual.password ? descifrarSecreto(actual.password) : "";
    const nuevaPassword = typeof password === "string" ? password : "";
    const passwordFinal = nuevaPassword || passwordActual;

    if (!passwordFinal) {
      return res.status(400).json({ message: "La contraseña del correo es requerida" });
    }

    const passwordGuardar = nuevaPassword ? cifrarSecreto(nuevaPassword) : actual.password;

    const result = await pool.query(
      `UPDATE correo_config
          SET activo = $1,
              host = $2,
              puerto = $3,
              seguro = $4,
              usuario = $5,
              password = $6,
              remitente_nombre = $7,
              remitente_correo = $8,
              actualizado_en = now()
        WHERE id = $9
        RETURNING *`,
      [
        activo !== false,
        host,
        puerto,
        seguro !== false,
        usuario,
        passwordGuardar,
        remitente_nombre || "",
        remitente_correo || usuario,
        id,
      ]
    );

    return res.json(configPublica(result.rows[0]));
  } catch (error) {
    console.error("[admin:actualizarConfigCorreo] Error:", error);
    return res.status(500).json({ message: "Error interno del servidor" });
  }
};
//#endregion

//#region Eliminar Configuración de Correo
export const eliminarConfigCorreo = async (req, res) => {
  const id = parseId(req.params.id);
  if (!id) {
    return res.status(400).json({ message: "Identificador no válido" });
  }

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const { rows } = await client.query(
      "DELETE FROM correo_config WHERE id = $1 RETURNING id, predeterminado",
      [id]
    );
    if (rows.length === 0) {
      await client.query("ROLLBACK");
      return res.status(404).json({ message: "Configuración de correo no encontrada" });
    }

    if (rows[0].predeterminado) {
      const { rows: siguiente } = await client.query(
        "SELECT id FROM correo_config ORDER BY activo DESC, id ASC LIMIT 1"
      );
      if (siguiente[0]) {
        await client.query("UPDATE correo_config SET predeterminado = true WHERE id = $1", [
          siguiente[0].id,
        ]);
      }
    }

    await client.query("COMMIT");
    return res.json({ message: "Configuración de correo eliminada", id: rows[0].id });
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    console.error("[admin:eliminarConfigCorreo] Error:", error);
    return res.status(500).json({ message: "Error interno del servidor" });
  } finally {
    client.release();
  }
};
//#endregion

//#region Marcar Configuración Predeterminada
export const marcarConfigPredeterminada = async (req, res) => {
  const id = parseId(req.params.id);
  if (!id) {
    return res.status(400).json({ message: "Identificador no válido" });
  }

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const { rows: existe } = await client.query(
      "SELECT id FROM correo_config WHERE id = $1",
      [id]
    );
    if (existe.length === 0) {
      await client.query("ROLLBACK");
      return res.status(404).json({ message: "Configuración de correo no encontrada" });
    }

    await client.query(
      "UPDATE correo_config SET predeterminado = false WHERE predeterminado = true AND id <> $1",
      [id]
    );
    const { rows } = await client.query(
      "UPDATE correo_config SET predeterminado = true WHERE id = $1 RETURNING *",
      [id]
    );
    await client.query("COMMIT");
    return res.json(configPublica(rows[0]));
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    console.error("[admin:marcarConfigPredeterminada] Error:", error);
    return res.status(500).json({ message: "Error interno del servidor" });
  } finally {
    client.release();
  }
};
//#endregion

//#region Probar Conexión SMTP
export const probarConexionCorreo = async (req, res) => {
  let transporter = null;
  try {
    let id = null;
    if (req.params.id !== undefined) {
      id = parseId(req.params.id);
      if (!id) {
        return res.status(400).json({ message: "Identificador no válido" });
      }
    }

    const row = await loadCorreoConfig(id);
    if (!row) {
      if (id != null) {
        return res.status(404).json({ message: "Configuración de correo no encontrada" });
      }
      return res.status(400).json({
        message:
          "Guarda primero una configuración de correo completa antes de probar la conexión.",
      });
    }

    if (isCpanelBridgeConfigured()) {
      if (!row.usuario && !row.remitente_correo) {
        return res.status(400).json({
          message: "La configuración de correo seleccionada está incompleta",
        });
      }
      await probarPuenteCorreo();
      return res.json({
        message: "Conexión con el puente de correo de cPanel verificada correctamente.",
      });
    }

    if (!row.host || !row.usuario || !row.password || !descifrarSecreto(row.password)) {
      return res.status(400).json({
        message:
          "Guarda primero una configuración de correo completa antes de probar la conexión.",
      });
    }

    transporter = crearTransportador(row);
    await transporter.verify();

    return res.json({ message: "Conexión SMTP verificada correctamente." });
  } catch (error) {
    console.error("[admin:probarConexionCorreo] Error:", error.message);
    return res.status(502).json({
      message: isCpanelBridgeConfigured()
        ? "No se pudo conectar con el puente de correo de cPanel."
        : "No se pudo conectar con el servidor SMTP. Verifica el servidor, puerto, seguridad y credenciales.",
      detail: error.message,
    });
  } finally {
    transporter?.close();
  }
};
//#endregion
