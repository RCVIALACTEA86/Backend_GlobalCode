import { Router } from "express";
import multer from "multer";
import { authRequired } from "../middlewares/validateToken.js";
import {
  subirProyecto,
  listarProyectos,
  descargarProyecto,
  eliminarProyecto,
  enviarPeticionTest,
  obtenerEstado,
} from "../controllers/proyectos.controller.js";

const router = Router();

const MAX_FILE_SIZE = 50 * 1024 * 1024;

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_FILE_SIZE },
  fileFilter: (req, file, cb) => {
    const nombre = (file.originalname || "").toLowerCase();
    const permitido =
      nombre.endsWith(".zip") ||
      nombre.endsWith(".rar") ||
      nombre.endsWith(".txt") ||
      nombre.endsWith(".md");

    if (!permitido) {
      return cb(new Error("Solo se permiten archivos .zip, .rar, .txt o .md"));
    }

    cb(null, true);
  },
});

const recibirArchivo = (req, res, next) => {
  upload.single("archivo")(req, res, (error) => {
    if (!error) return next();

    if (error.code === "LIMIT_FILE_SIZE") {
      return res.status(413).json({ message: "El archivo supera el límite de 50 MB" });
    }

    return res.status(400).json({ message: error.message || "Error al subir el archivo" });
  });
};

router.post("/", authRequired, recibirArchivo, subirProyecto);
router.get("/", authRequired, listarProyectos);
router.get("/estado", authRequired, obtenerEstado);
router.post("/test-request", authRequired, enviarPeticionTest);
router.get("/:id/descargar", authRequired, descargarProyecto);
router.delete("/:id", authRequired, eliminarProyecto);

export default router;
