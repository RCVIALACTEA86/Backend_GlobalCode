import { z } from "zod";

export const checkoutSchema = z.object({
  tipo: z.enum(["unico", "ilimitado"], {
    errorMap: () => ({ message: "El tipo debe ser 'unico' o 'ilimitado'" }),
  }),
});
