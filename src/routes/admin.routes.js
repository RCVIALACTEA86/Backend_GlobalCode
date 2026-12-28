import { Router } from "express";
import multer from "multer";
import { validateSchema } from "../middlewares/validator.middleware.js";
import { adminAuthRequired, superadminRequired } from "../middlewares/adminAuth.js";
import {
  adminLoginSchema,
  crearAdminSchema,
  perfilesHabilitadoSchema,
  crearFolioEmpresaSchema,
  crearFolioAccesoSchema,
  actualizarFolioEmpresaSchema,
  actualizarFolioAccesoSchema,
} from "../schemas/admin.schema.js";
import {
  loginAdmin,
  logoutAdmin,
  verifyAdmin,
  listarUsuarios,
  listarEventosPago,
  eliminarUsuario,
  actualizarPerfilesHabilitado,
  listarAdmins,
  crearAdmin,
} from "../controllers/admin.controller.js";
import {
  listarFoliosEmpresas,
  crearFolioEmpresa,
  actualizarFolioEmpresa,
  eliminarFolioEmpresa,
  listarFoliosAccesos,
  crearFolioAcceso,
  actualizarFolioAcceso,
  eliminarFolioAcceso,
  importarFoliosAcceso,
} from "../controllers/adminFolios.controller.js";
import {
  listarDocumentosUsuarios,
  descargarDocumentoProyecto,
  descargarDocumentoPerfil,
} from "../controllers/adminDocumentos.controller.js";
import {
  listarConfigCorreo,
  crearConfigCorreo,
  actualizarConfigCorreo,
  eliminarConfigCorreo,
  marcarConfigPredeterminada,
  probarConexionCorreo,
} from "../controllers/adminCorreo.controller.js";
import {
  listarPlantillasCorreo,
  crearPlantillaCorreo,
  actualizarPlantillaCorreo,
  eliminarPlantillaCorreo,
  subirFirmaPlantilla,
  eliminarFirmaPlantilla,
  obtenerFirmaPlantilla,
} from "../controllers/adminPlantillas.controller.js";
import { procesarCorreoAutomatico } from "../controllers/adminProcesoCorreo.controller.js";
import {
  correoConfigSchema,
  crearPlantillaCorreoSchema,
  actualizarPlantillaCorreoSchema,
  procesoCorreoAccesoSchema,
} from "../schemas/admin.schema.js";

const router = Router();

const MAX_EXCEL_SIZE = 5 * 1024 * 1024;
const MAX_FIRMA_SIZE = 2 * 1024 * 1024;
const FIRMA_EXTENSIONS = new Set(["png", "jpg", "jpeg", "webp", "gif"]);
const FIRMA_MIMES = new Set(["image/png", "image/jpeg", "image/jpg", "image/webp", "image/gif"]);

const uploadFirma = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_FIRMA_SIZE },
  fileFilter: (req, file, cb) => {
    const nombre = (file.originalname || "").toLowerCase();
    const extension = nombre.includes(".") ? nombre.split(".").pop() : "";
    if (!FIRMA_EXTENSIONS.has(extension) || !FIRMA_MIMES.has(file.mimetype)) {
      return cb(new Error("Solo se permiten imágenes PNG, JPG, WEBP o GIF"));
    }
    cb(null, true);
  },
});

const recibirFirma = (req, res, next) => {
  uploadFirma.single("firma")(req, res, (error) => {
    if (!error) return next();

    if (error.code === "LIMIT_FILE_SIZE") {
      return res.status(413).json({ message: "La imagen supera el límite de 2 MB" });
    }

    return res.status(400).json({ message: error.message || "Error al subir la imagen de firma" });
  });
};

const uploadExcel = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_EXCEL_SIZE },
  fileFilter: (req, file, cb) => {
    const nombre = (file.originalname || "").toLowerCase();
    if (!nombre.endsWith(".xlsx")) {
      return cb(new Error("Solo se permiten archivos .xlsx"));
    }
    cb(null, true);
  },
});

const recibirExcel = (req, res, next) => {
  uploadExcel.single("archivo")(req, res, (error) => {
    if (!error) return next();

    if (error.code === "LIMIT_FILE_SIZE") {
      return res.status(413).json({ message: "El archivo supera el límite de 5 MB" });
    }

    return res.status(400).json({ message: error.message || "Error al subir el archivo" });
  });
};

router.post("/login", validateSchema(adminLoginSchema), loginAdmin);
router.post("/logout", logoutAdmin);
router.get("/verify", adminAuthRequired, verifyAdmin);

router.get("/usuarios", adminAuthRequired, listarUsuarios);
router.get("/pagos", adminAuthRequired, listarEventosPago);
router.delete("/usuarios/:id", adminAuthRequired, eliminarUsuario);
router.patch(
  "/usuarios/:id/perfiles-habilitado",
  adminAuthRequired,
  validateSchema(perfilesHabilitadoSchema),
  actualizarPerfilesHabilitado
);
router.get("/admins", adminAuthRequired, listarAdmins);
router.post(
  "/admins",
  adminAuthRequired,
  superadminRequired,
  validateSchema(crearAdminSchema),
  crearAdmin
);

router.get("/folios/empresas", adminAuthRequired, listarFoliosEmpresas);
router.post(
  "/folios/empresas",
  adminAuthRequired,
  validateSchema(crearFolioEmpresaSchema),
  crearFolioEmpresa
);
router.put(
  "/folios/empresas/:folio",
  adminAuthRequired,
  validateSchema(actualizarFolioEmpresaSchema),
  actualizarFolioEmpresa
);
router.delete("/folios/empresas/:folio", adminAuthRequired, eliminarFolioEmpresa);

router.get("/folios/accesos", adminAuthRequired, listarFoliosAccesos);
router.post(
  "/folios/accesos",
  adminAuthRequired,
  validateSchema(crearFolioAccesoSchema),
  crearFolioAcceso
);
router.post(
  "/folios/accesos/importar",
  adminAuthRequired,
  recibirExcel,
  importarFoliosAcceso
);
router.post(
  "/folios/accesos/proceso-correo",
  adminAuthRequired,
  validateSchema(procesoCorreoAccesoSchema),
  procesarCorreoAutomatico
);
router.put(
  "/folios/accesos/:id",
  adminAuthRequired,
  validateSchema(actualizarFolioAccesoSchema),
  actualizarFolioAcceso
);
router.delete("/folios/accesos/:id", adminAuthRequired, eliminarFolioAcceso);

router.get("/correo", adminAuthRequired, listarConfigCorreo);
router.post(
  "/correo",
  adminAuthRequired,
  validateSchema(correoConfigSchema),
  crearConfigCorreo
);
router.post("/correo/probar", adminAuthRequired, probarConexionCorreo);
router.put(
  "/correo/:id",
  adminAuthRequired,
  validateSchema(correoConfigSchema),
  actualizarConfigCorreo
);
router.delete("/correo/:id", adminAuthRequired, eliminarConfigCorreo);
router.patch("/correo/:id/predeterminada", adminAuthRequired, marcarConfigPredeterminada);
router.post("/correo/:id/probar", adminAuthRequired, probarConexionCorreo);

router.get("/plantillas-correo", adminAuthRequired, listarPlantillasCorreo);
router.post(
  "/plantillas-correo",
  adminAuthRequired,
  validateSchema(crearPlantillaCorreoSchema),
  crearPlantillaCorreo
);
router.put(
  "/plantillas-correo/:id",
  adminAuthRequired,
  validateSchema(actualizarPlantillaCorreoSchema),
  actualizarPlantillaCorreo
);
router.delete("/plantillas-correo/:id", adminAuthRequired, eliminarPlantillaCorreo);
router.post(
  "/plantillas-correo/:id/firma",
  adminAuthRequired,
  recibirFirma,
  subirFirmaPlantilla
);
router.get("/plantillas-correo/:id/firma", adminAuthRequired, obtenerFirmaPlantilla);
router.delete("/plantillas-correo/:id/firma", adminAuthRequired, eliminarFirmaPlantilla);

router.get("/documentos", adminAuthRequired, listarDocumentosUsuarios);
router.get(
  "/documentos/proyectos/:id/descargar",
  adminAuthRequired,
  descargarDocumentoProyecto
);
router.get(
  "/documentos/perfiles/:idusuario/descargar",
  adminAuthRequired,
  descargarDocumentoPerfil
);

export default router;
