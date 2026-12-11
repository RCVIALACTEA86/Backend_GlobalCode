import { z } from "zod";

const emailField = z
  .string({ required_error: "correoRegistro es requerido" })
  .trim()
  .toLowerCase()
  .email({ message: "Correo no válido" });

export const registerSchema = z.object({
  nombres: z
    .string({ required_error: "nombres es requerido" })
    .trim()
    .min(1, { message: "Los nombres son obligatorios" }),
  apellidos: z
    .string({ required_error: "apellidos es requerido" })
    .trim()
    .min(1, { message: "Los apellidos son obligatorios" }),
  correoRegistro: emailField,
  password: z
    .string({ required_error: "password es requerido" })
    .min(6, { message: "La contraseña debe tener al menos 6 caracteres" }),
  remember: z.boolean().optional(),
});

export const loginSchema = z.object({
  correoRegistro: emailField,
  password: z.string({ required_error: "password es requerido" }),
  remember: z.boolean().optional(),
});
