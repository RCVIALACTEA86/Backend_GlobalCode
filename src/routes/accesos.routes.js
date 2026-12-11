import { Router } from "express";
import { authRequired } from "../middlewares/validateToken.js";
import { validarFolioAcceso } from "../controllers/accesos.controller.js";

const router = Router();

router.get("/:folio", authRequired, validarFolioAcceso);

export default router;
