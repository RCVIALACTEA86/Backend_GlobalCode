import { Router } from "express";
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
} from "../controllers/adminFolios.controller.js";
import {
  listarDocumentosUsuarios,
  descargarDocumentoProyecto,
  descargarDocumentoPerfil,
} from "../controllers/adminDocumentos.controller.js";

const router = Router();

router.post("/login", validateSchema(adminLoginSchema), loginAdmin);
router.post("/logout", logoutAdmin);
router.get("/verify", adminAuthRequired, verifyAdmin);

router.get("/usuarios", adminAuthRequired, listarUsuarios);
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
router.put(
  "/folios/accesos/:id",
  adminAuthRequired,
  validateSchema(actualizarFolioAccesoSchema),
  actualizarFolioAcceso
);
router.delete("/folios/accesos/:id", adminAuthRequired, eliminarFolioAcceso);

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
