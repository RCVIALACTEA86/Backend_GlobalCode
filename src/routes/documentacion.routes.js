import { Router } from "express";
import { authRequired } from "../middlewares/validateToken.js";
import { registrarDescargaDocumentacion } from "../controllers/documentacion.controller.js";

const router = Router();

router.post("/descargar", authRequired, registrarDescargaDocumentacion);

export default router;
