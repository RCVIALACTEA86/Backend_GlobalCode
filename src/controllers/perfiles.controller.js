import { pool } from "../db.js";

const MENSAJE_NO_HABILITADO =
  "La sección Documentación & Perfiles no está habilitada para tu cuenta.";

const perfilesHabilitado = async (idusuario) => {
  const { rows } = await pool.query(
    "SELECT perfiles_habilitado FROM usuarios WHERE idusuario = $1",
    [idusuario]
  );
  return rows[0]?.perfiles_habilitado === true;
};

const rechazarSiNoHabilitado = async (req, res) => {
  if (await perfilesHabilitado(req.user.id)) return false;
  res.status(403).json({ code: "PERFILES_NO_HABILITADO", message: MENSAJE_NO_HABILITADO });
  return true;
};

export const obtenerPerfil = async (req, res) => {
  try {
    if (await rechazarSiNoHabilitado(req, res)) return;

    const { rows } = await pool.query(
      `SELECT idperfil, nombre_archivo, mimetype, tamano, creado_en, actualizado_en
         FROM perfiles
        WHERE idusuario = $1`,
      [req.user.id]
    );

    return res.json(rows[0] ?? null);
  } catch (error) {
    console.error("[perfiles:obtener] Error:", error);
    return res.status(500).json({ message: "Error interno del servidor" });
  }
};

export const subirPerfil = async (req, res) => {
  try {
    if (await rechazarSiNoHabilitado(req, res)) return;

    const file = req.file;

    if (!file) {
      return res
        .status(400)
        .json({ message: "Debes adjuntar un archivo .zip o .rar con tu documentación" });
    }

    const nombre = (file.originalname || "").toLowerCase();
    const esZipRar = nombre.endsWith(".zip") || nombre.endsWith(".rar");

    if (!esZipRar) {
      return res
        .status(400)
        .json({ message: "Solo se permiten archivos .zip o .rar para la documentación" });
    }

    const { rows } = await pool.query(
      `INSERT INTO perfiles (idusuario, nombre_archivo, mimetype, tamano, contenido)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (idusuario)
       DO UPDATE SET
         nombre_archivo = EXCLUDED.nombre_archivo,
         mimetype = EXCLUDED.mimetype,
         tamano = EXCLUDED.tamano,
         contenido = EXCLUDED.contenido,
         actualizado_en = now()
       RETURNING idperfil, nombre_archivo, mimetype, tamano, creado_en, actualizado_en`,
      [req.user.id, file.originalname, file.mimetype, file.size, file.buffer]
    );

    return res.status(201).json(rows[0]);
  } catch (error) {
    console.error("[perfiles:subir] Error:", error);
    return res.status(500).json({ message: "Error interno del servidor" });
  }
};

export const eliminarPerfil = async (req, res) => {
  try {
    if (await rechazarSiNoHabilitado(req, res)) return;

    const { rows } = await pool.query(
      "DELETE FROM perfiles WHERE idusuario = $1 RETURNING idperfil",
      [req.user.id]
    );

    if (rows.length === 0) {
      return res.status(404).json({ message: "No hay documentación cargada" });
    }

    return res.json({ message: "Documentación eliminada", idperfil: rows[0].idperfil });
  } catch (error) {
    console.error("[perfiles:eliminar] Error:", error);
    return res.status(500).json({ message: "Error interno del servidor" });
  }
};
