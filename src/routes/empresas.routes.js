import { Router } from "express";
import { authRequired } from "../middlewares/validateToken.js";
import { validarFolioEmpresa } from "../controllers/empresas.controller.js";

const router = Router();

router.get("/:folio", authRequired, validarFolioEmpresa);

export default router;
