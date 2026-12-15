import { Router } from "express";
import multer from "multer";
import { authRequired } from "../middlewares/validateToken.js";
import { obtenerPerfil, subirPerfil, eliminarPerfil } from "../controllers/perfiles.controller.js";

const router = Router();

const MAX_FILE_SIZE = 50 * 1024 * 1024;

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_FILE_SIZE },
  fileFilter: (req, file, cb) => {
    const nombre = (file.originalname || "").toLowerCase();
    const permitido = nombre.endsWith(".zip") || nombre.endsWith(".rar");

    if (!permitido) {
      return cb(new Error("Solo se permiten archivos .zip o .rar"));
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

router.use(authRequired);

router.get("/", obtenerPerfil);
router.post("/", recibirArchivo, subirPerfil);
router.delete("/", eliminarPerfil);

export default router;
