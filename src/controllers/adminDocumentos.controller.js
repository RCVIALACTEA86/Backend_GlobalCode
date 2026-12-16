import { pool } from "../db.js";

const TIPOS_ORDEN = ["backend", "frontend", "bd", "readme"];

export const listarDocumentosUsuarios = async (req, res) => {
  try {
    const [usuariosRes, proyectosRes, perfilesRes] = await Promise.all([
      pool.query(
        `SELECT idusuario, nombres, apellidos, correoregistro
           FROM usuarios
          WHERE rol IS NULL OR rol NOT IN ('admin', 'superadmin')
          ORDER BY creado_en DESC, idusuario DESC`
      ),
      pool.query(
        `SELECT p.idproyecto, p.idusuario, p.tipo, p.nombre_archivo, p.mimetype,
                p.tamano, p.creado_en
           FROM proyectos p
           JOIN usuarios u ON u.idusuario = p.idusuario
          WHERE u.rol IS NULL OR u.rol NOT IN ('admin', 'superadmin')
          ORDER BY p.tipo ASC, p.creado_en DESC`
      ),
      pool.query(
        `SELECT p.idperfil, p.idusuario, p.nombre_archivo, p.mimetype,
                p.tamano, p.creado_en, p.actualizado_en
           FROM perfiles p
           JOIN usuarios u ON u.idusuario = p.idusuario
          WHERE u.rol IS NULL OR u.rol NOT IN ('admin', 'superadmin')`
      ),
    ]);

    const proyectosPorUsuario = new Map();
    for (const proyecto of proyectosRes.rows) {
      const lista = proyectosPorUsuario.get(proyecto.idusuario) ?? [];
      lista.push(proyecto);
      proyectosPorUsuario.set(proyecto.idusuario, lista);
    }

    const perfilesPorUsuario = new Map(
      perfilesRes.rows.map((perfil) => [perfil.idusuario, perfil])
    );

    const resultado = usuariosRes.rows.map((usuario) => {
      const archivos = proyectosPorUsuario.get(usuario.idusuario) ?? [];
      archivos.sort((a, b) => {
        const ia = TIPOS_ORDEN.indexOf(a.tipo);
        const ib = TIPOS_ORDEN.indexOf(b.tipo);
        return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
      });

      return {
        ...usuario,
        archivos,
        perfil: perfilesPorUsuario.get(usuario.idusuario) ?? null,
      };
    });

    return res.json(resultado);
  } catch (error) {
    console.error("[admin:listarDocumentosUsuarios] Error:", error);
    return res.status(500).json({ message: "Error interno del servidor" });
  }
};

export const descargarDocumentoProyecto = async (req, res) => {
  const id = Number(req.params.id);

  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ message: "Identificador no válido" });
  }

  try {
    const { rows } = await pool.query(
      `SELECT p.nombre_archivo, p.mimetype, p.contenido
         FROM proyectos p
         JOIN usuarios u ON u.idusuario = p.idusuario
        WHERE p.idproyecto = $1
          AND (u.rol IS NULL OR u.rol NOT IN ('admin', 'superadmin'))`,
      [id]
    );

    if (rows.length === 0) {
      return res.status(404).json({ message: "Archivo no encontrado" });
    }

    const proyecto = rows[0];
    const nombre = proyecto.nombre_archivo.replace(/"/g, "");

    res.setHeader("Content-Type", proyecto.mimetype || "application/octet-stream");
    res.setHeader("Content-Disposition", `attachment; filename="${nombre}"`);

    return res.send(proyecto.contenido);
  } catch (error) {
    console.error("[admin:descargarDocumentoProyecto] Error:", error);
    return res.status(500).json({ message: "Error interno del servidor" });
  }
};

export const descargarDocumentoPerfil = async (req, res) => {
  const idusuario = Number(req.params.idusuario);

  if (!Number.isInteger(idusuario) || idusuario <= 0) {
    return res.status(400).json({ message: "Identificador no válido" });
  }

  try {
    const { rows } = await pool.query(
      `SELECT p.nombre_archivo, p.mimetype, p.contenido
         FROM perfiles p
         JOIN usuarios u ON u.idusuario = p.idusuario
        WHERE p.idusuario = $1
          AND (u.rol IS NULL OR u.rol NOT IN ('admin', 'superadmin'))`,
      [idusuario]
    );

    if (rows.length === 0) {
      return res.status(404).json({ message: "Archivo no encontrado" });
    }

    const perfil = rows[0];
    const nombre = perfil.nombre_archivo.replace(/"/g, "");

    res.setHeader("Content-Type", perfil.mimetype || "application/octet-stream");
    res.setHeader("Content-Disposition", `attachment; filename="${nombre}"`);

    return res.send(perfil.contenido);
  } catch (error) {
    console.error("[admin:descargarDocumentoPerfil] Error:", error);
    return res.status(500).json({ message: "Error interno del servidor" });
  }
};
