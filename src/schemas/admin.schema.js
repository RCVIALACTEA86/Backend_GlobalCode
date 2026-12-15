import { z } from "zod";

const emailField = z
  .string({ required_error: "correoRegistro es requerido" })
  .trim()
  .toLowerCase()
  .email({ message: "Correo no válido" });

export const adminLoginSchema = z.object({
  correoRegistro: emailField,
  password: z.string({ required_error: "password es requerido" }),
  remember: z.boolean().optional(),
});

export const crearAdminSchema = z.object({
  nombres: z.string().trim().max(120).optional(),
  apellidos: z.string().trim().max(120).optional(),
  correoRegistro: emailField,
  password: z
    .string({ required_error: "password es requerido" })
    .min(6, { message: "La contraseña debe tener al menos 6 caracteres" }),
});

export const perfilesHabilitadoSchema = z.object({
  habilitado: z.boolean({ required_error: "habilitado es requerido" }),
});

const folioField = z
  .string({ required_error: "folio es requerido" })
  .trim()
  .transform((value) => value.toUpperCase())
  .refine((value) => /^(?=.*[A-Z])(?=.*\d)[A-Z0-9]{12}$/.test(value), {
    message: "El folio debe tener 12 caracteres (letras mayúsculas y números)",
  });

export const crearFolioEmpresaSchema = z.object({
  folio: folioField,
  nombre_empresa: z
    .string({ required_error: "nombre_empresa es requerido" })
    .trim()
    .min(1, { message: "El nombre de la empresa es requerido" })
    .max(255),
  tipo_empresa: z
    .string({ required_error: "tipo_empresa es requerido" })
    .trim()
    .min(1, { message: "El tipo de empresa es requerido" })
    .max(255),
  estatus: z.string().trim().max(30).optional(),
});

export const crearFolioAccesoSchema = z.object({
  nombres_aspirante: z
    .string({ required_error: "nombres_aspirante es requerido" })
    .trim()
    .min(1, { message: "El nombre del aspirante es requerido" })
    .max(255),
  apellidos_aspirante: z
    .string({ required_error: "apellidos_aspirante es requerido" })
    .trim()
    .min(1, { message: "Los apellidos del aspirante son requeridos" })
    .max(255),
  correo: z
    .string({ required_error: "correo es requerido" })
    .trim()
    .toLowerCase()
    .email({ message: "Correo del aspirante no válido" }),
  folio: folioField,
  estatus: z.string().trim().max(30).optional(),
});

export const actualizarFolioEmpresaSchema = crearFolioEmpresaSchema;

export const actualizarFolioAccesoSchema = crearFolioAccesoSchema;
