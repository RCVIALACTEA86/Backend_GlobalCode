import { Router } from "express";
import { getStatus, createCheckout } from "../controllers/payments.controller.js";
import { authRequired } from "../middlewares/validateToken.js";
import { validateSchema } from "../middlewares/validator.middleware.js";
import { checkoutSchema } from "../schemas/payment.schema.js";

const router = Router();

// El webhook se monta aparte en app.js (necesita el body "raw").
router.use(authRequired);

router.get("/status", getStatus);
router.post("/checkout", validateSchema(checkoutSchema), createCheckout);

export default router;
