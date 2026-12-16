import { pool } from "../db.js";
import { loadAcceso } from "../libs/acceso.js";

// El Frontend es opcional: no es necesario cargarlo para enviar la petición.
const TIPOS_REQUERIDOS = ["backend", "bd", "readme"];
const FOLIO_REGEX = /^(?=.*[A-Z])(?=.*\d)[A-Z0-9]{12}$/;

export const subirProyecto = async (req, res) => {
  try {
    const file = req.file;

    if (!file) {
      return res.status(400).json({ message: "Debes adjuntar un archivo" });
    }

    const acceso = await loadAcceso(req.user.id);
    if (acceso?.plazoVencido) {
      return res.status(403).json({
        message:
          "El plazo de 120 horas (5 días) para completar el proceso ha vencido; no puedes cargar más archivos",
        code: "PLAZO_VENCIDO",
      });
    }
    if (acceso?.bloqueado) {
      return res.status(403).json({
        message: "La petición de test ya fue enviada; no puedes cargar más archivos",
      });
    }

    const tipoSolicitado = req.body.tipo;
    const tipo = ["frontend", "readme", "bd"].includes(tipoSolicitado)
      ? tipoSolicitado
      : "backend";

    const nombre = (file.originalname || "").toLowerCase();
    const esZipRar = nombre.endsWith(".zip") || nombre.endsWith(".rar");
    const esReadme = nombre.endsWith(".txt") || nombre.endsWith(".md");

    if (tipo === "readme" && !esReadme) {
      return res
        .status(400)
        .json({ message: "Para Readme debes subir un archivo .txt o .md" });
    }
    if (tipo !== "readme" && !esZipRar) {
      return res.status(400).json({ message: "Solo se permiten archivos .zip o .rar" });
    }

    const { rows } = await pool.query(
      `INSERT INTO proyectos (idusuario, tipo, nombre_archivo, mimetype, tamano, contenido)
       VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT (idusuario, tipo)
       DO UPDATE SET
         nombre_archivo = EXCLUDED.nombre_archivo,
         mimetype = EXCLUDED.mimetype,
         tamano = EXCLUDED.tamano,
         contenido = EXCLUDED.contenido,
         creado_en = now()
       RETURNING idproyecto, tipo, nombre_archivo, tamano, creado_en`,
      [req.user.id, tipo, file.originalname, file.mimetype, file.size, file.buffer]
    );

    return res.status(201).json(rows[0]);
  } catch (error) {
    console.error("[proyectos:subir] Error:", error);
    return res.status(500).json({ message: "Error interno del servidor" });
  }
};

export const listarProyectos = async (req, res) => {
  try {
    const { rows } = await pool.query(
      `SELECT idproyecto, tipo, nombre_archivo, mimetype, tamano, creado_en
       FROM proyectos
       WHERE idusuario = $1
       ORDER BY creado_en DESC`,
      [req.user.id]
    );

    return res.json(rows);
  } catch (error) {
    console.error("[proyectos:listar] Error:", error);
    return res.status(500).json({ message: "Error interno del servidor" });
  }
};

export const obtenerEstado = async (req, res) => {
  try {
    const acceso = await loadAcceso(req.user.id);
    if (!acceso) {
      return res.status(404).json({ message: "Usuario no encontrado!!" });
    }
    return res.json(acceso);
  } catch (error) {
    console.error("[proyectos:estado] Error:", error);
    return res.status(500).json({ message: "Error interno del servidor" });
  }
};

export const enviarPeticionTest = async (req, res) => {
  try {
    const acceso = await loadAcceso(req.user.id);
    if (!acceso) {
      return res.status(404).json({ message: "Usuario no encontrado!!" });
    }

    if (acceso.plazoVencido) {
      return res.status(403).json({
        message:
          "El plazo de 120 horas (5 días) para completar el proceso ha vencido; no puedes enviar la petición",
        code: "PLAZO_VENCIDO",
      });
    }

    if (acceso.unicoVencido && !acceso.suscripcionActiva) {
      return res.status(403).json({
        message:
          "Tu acceso de 24 horas ha vencido. Paga de nuevo ($40) o contrata el plan mensual ($90) para enviar otra petición.",
        code: "ACCESO_VENCIDO",
      });
    }

    if (acceso.bloqueado) {
      return res.status(403).json({
        message:
          "La petición de test ya fue enviada. Paga de nuevo o contrata el plan mensual para enviar otra.",
        code: "TEST_BLOQUEADO",
      });
    }

    if (!acceso.tieneAcceso) {
      return res.status(402).json({
        message:
          "Debes pagar un acceso de 24 horas ($40) o el plan mensual ilimitado ($90) para enviar el test.",
        code: "PAGO_REQUERIDO",
      });
    }

    const folio = String(req.body?.folio ?? "").trim().toUpperCase();

    if (!FOLIO_REGEX.test(folio)) {
      return res.status(400).json({
        message:
          "El Folio de Empresa debe tener 12 caracteres (letras mayúsculas y números)",
      });
    }

    const empresa = await pool.query(
      "SELECT folio, nombre_empresa, tipo_empresa, estatus FROM empresas WHERE folio = $1",
      [folio]
    );

    if (empresa.rows.length === 0) {
      return res.status(404).json({ message: "Folio de Empresa no válido" });
    }

    if (String(empresa.rows[0].estatus).trim().toLowerCase() !== "activo") {
      return res.status(403).json({ message: "El Folio de Empresa no está activo" });
    }

    const folioAcceso = String(req.body?.folioAcceso ?? "")
      .trim()
      .toUpperCase();

    if (!FOLIO_REGEX.test(folioAcceso)) {
      return res.status(400).json({
        message:
          "El Folio de Acceso debe tener 12 caracteres (letras mayúsculas y números)",
      });
    }

    const accesoFolio = await pool.query(
      `SELECT id, nombres_aspirante, apellidos_aspirante, correo_aspirante, folio, estatus
         FROM accesos WHERE folio = $1`,
      [folioAcceso]
    );

    if (accesoFolio.rows.length === 0) {
      return res.status(404).json({ message: "Folio de Acceso no válido" });
    }

    if (String(accesoFolio.rows[0].estatus).trim().toLowerCase() !== "activo") {
      return res.status(403).json({
        code: "FOLIO_ACCESO_CADUCADO",
        message: "El Folio de Acceso ha caducado, imposible enviar petición de Test.",
      });
    }

    const correoUsuario = String(req.user?.correoRegistro ?? "")
      .trim()
      .toLowerCase();
    const correoAspirante = String(accesoFolio.rows[0].correo_aspirante ?? "")
      .trim()
      .toLowerCase();
    if (!correoAspirante || correoAspirante !== correoUsuario) {
      return res.status(403).json({
        code: "FOLIO_ACCESO_AJENO",
        message: "El Folio de Acceso no corresponde a tu cuenta.",
      });
    }

    const { rows } = await pool.query(
      "SELECT tipo FROM proyectos WHERE idusuario = $1",
      [req.user.id]
    );

    const tipos = new Set(rows.map((row) => row.tipo));
    const faltantes = TIPOS_REQUERIDOS.filter((tipo) => !tipos.has(tipo));

    if (faltantes.length > 0) {
      const etiquetas = { backend: "backend", frontend: "frontend", bd: "base de datos", readme: "readme" };
      return res.status(409).json({
        message: `Faltan archivos: ${faltantes.map((tipo) => etiquetas[tipo] ?? tipo).join(", ")}`,
        faltantes,
      });
    }

    // Acceso verificado (suscripción activa o ventana de 24 h del pago único):
    // se registra el envío sin límite de peticiones.
    await pool.query(
      "UPDATE usuarios SET test_enviado = true WHERE idusuario = $1",
      [req.user.id]
    );

    const aspirante = accesoFolio.rows[0];

    return res.json({
      message: "Petición de test enviada correctamente",
      empresa: empresa.rows[0].nombre_empresa,
      aspirante: `${aspirante.nombres_aspirante} ${aspirante.apellidos_aspirante}`.trim(),
    });
  } catch (error) {
    console.error("[proyectos:enviarPeticionTest] Error:", error);
    return res.status(500).json({ message: "Error interno del servidor" });
  }
};

export const eliminarProyecto = async (req, res) => {
  try {
    const acceso = await loadAcceso(req.user.id);
    if (acceso?.plazoVencido) {
      return res.status(403).json({
        message:
          "El plazo de 120 horas (5 días) para completar el proceso ha vencido; no puedes eliminar archivos",
        code: "PLAZO_VENCIDO",
      });
    }
    if (acceso?.bloqueado) {
      return res.status(403).json({
        message: "La petición de test ya fue enviada; no puedes eliminar archivos",
      });
    }

    const { rows } = await pool.query(
      `DELETE FROM proyectos
       WHERE idproyecto = $1 AND idusuario = $2
       RETURNING idproyecto`,
      [req.params.id, req.user.id]
    );

    if (rows.length === 0) {
      return res.status(404).json({ message: "Archivo no encontrado" });
    }

    return res.json({ message: "Archivo eliminado", idproyecto: rows[0].idproyecto });
  } catch (error) {
    console.error("[proyectos:eliminar] Error:", error);
    return res.status(500).json({ message: "Error interno del servidor" });
  }
};

export const descargarProyecto = async (req, res) => {
  try {
    const { rows } = await pool.query(
      `SELECT nombre_archivo, mimetype, contenido
       FROM proyectos
       WHERE idproyecto = $1 AND idusuario = $2`,
      [req.params.id, req.user.id]
    );

    if (rows.length === 0) {
      return res.status(404).json({ message: "Proyecto no encontrado" });
    }

    const proyecto = rows[0];
    const nombre = proyecto.nombre_archivo.replace(/"/g, "");

    res.setHeader("Content-Type", proyecto.mimetype || "application/octet-stream");
    res.setHeader("Content-Disposition", `attachment; filename="${nombre}"`);

    return res.send(proyecto.contenido);
  } catch (error) {
    console.error("[proyectos:descargar] Error:", error);
    return res.status(500).json({ message: "Error interno del servidor" });
  }
};
