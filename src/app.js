import express from "express";
import morgan from "morgan";
import cookieParser from "cookie-parser";
import cors from "cors";

import authRoutes from "./routes/auth.routes.js";
import proyectosRoutes from "./routes/proyectos.routes.js";
import paymentsRoutes from "./routes/payments.routes.js";
import adminRoutes from "./routes/admin.routes.js";
import documentacionRoutes from "./routes/documentacion.routes.js";
import empresasRoutes from "./routes/empresas.routes.js";
import accesosRoutes from "./routes/accesos.routes.js";
import perfilesRoutes from "./routes/perfiles.routes.js";
import { webhook as stripeWebhook } from "./controllers/payments.controller.js";

const allowedOrigins = (process.env.FRONTEND_URL || "http://localhost:5140")
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);

const app = express();

app.set("trust proxy", 1);

app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin || allowedOrigins.includes(origin)) {
        callback(null, true);
      } else {
        console.warn("Origen no permitido por CORS:", origin);
        callback(null, false);
      }
    },
    credentials: true,
  })
);

app.get("/", (req, res) => {
  res.send("Proceso API Iniciado");
});

// Webhook de Stripe: requiere el body "raw", por eso va ANTES de express.json().
app.post(
  "/apiglobalcode/payments/webhook",
  express.raw({ type: "application/json" }),
  stripeWebhook
);

app.use(morgan("dev"));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser());

app.use("/apiglobalcode/", authRoutes);
app.use("/apiglobalcode/proyectos", proyectosRoutes);
app.use("/apiglobalcode/payments", paymentsRoutes);
app.use("/apiglobalcode/admin", adminRoutes);
app.use("/apiglobalcode/documentacion", documentacionRoutes);
app.use("/apiglobalcode/empresas", empresasRoutes);
app.use("/apiglobalcode/accesos", accesosRoutes);
app.use("/apiglobalcode/perfiles", perfilesRoutes);

export default app;
