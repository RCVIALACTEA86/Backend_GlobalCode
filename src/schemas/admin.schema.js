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
  correo_enviado: z.boolean().optional(),
});

export const actualizarFolioEmpresaSchema = crearFolioEmpresaSchema;

export const actualizarFolioAccesoSchema = crearFolioAccesoSchema;

const puertoField = z.preprocess(
  (value) => (typeof value === "string" && value.trim() !== "" ? Number(value) : value),
  z
    .number({
      required_error: "El puerto es requerido",
      invalid_type_error: "El puerto no es válido",
    })
    .int({ message: "El puerto no es válido" })
    .min(1, { message: "El puerto debe estar entre 1 y 65535" })
    .max(65535, { message: "El puerto debe estar entre 1 y 65535" })
);

export const crearPlantillaCorreoSchema = z.object({
  nombre: z
    .string({ required_error: "El nombre de la plantilla es requerido" })
    .trim()
    .min(1, { message: "El nombre de la plantilla es requerido" })
    .max(150),
  tipo: z.enum(["registro_usuario", "recepcion_documentos"], {
    required_error: "El tipo de plantilla es requerido",
    invalid_type_error: "Tipo de plantilla no válido",
  }),
  asunto: z
    .string({ required_error: "El asunto es requerido" })
    .trim()
    .min(1, { message: "El asunto es requerido" })
    .max(255),
  contenido_html: z
    .string({ required_error: "El contenido HTML es requerido" })
    .trim()
    .min(1, { message: "El contenido HTML es requerido" })
    .max(200000),
});

export const actualizarPlantillaCorreoSchema = crearPlantillaCorreoSchema;

const idProcesoField = ({ required, invalid }) =>
  z.preprocess(
    (value) => (typeof value === "string" && value.trim() !== "" ? Number(value) : value),
    z
      .number({
        required_error: required,
        invalid_type_error: invalid,
      })
      .int({ message: invalid })
      .positive({ message: invalid })
  );

export const procesoCorreoAccesoSchema = z.object({
  configId: idProcesoField({
    required: "Selecciona un correo remitente",
    invalid: "Correo remitente no válido",
  }),
  plantillaId: idProcesoField({
    required: "Selecciona una plantilla de correo",
    invalid: "Plantilla de correo no válida",
  }),
  folioEmpresa: folioField,
});

export const correoConfigSchema = z.object({
  activo: z.boolean().optional().default(true),
  host: z
    .string({ required_error: "El servidor SMTP es requerido" })
    .trim()
    .min(1, { message: "El servidor SMTP es requerido" })
    .max(255),
  puerto: puertoField,
  seguro: z.boolean().optional().default(true),
  usuario: z
    .string({ required_error: "El correo de usuario es requerido" })
    .trim()
    .min(1, { message: "El correo de usuario es requerido" })
    .max(255)
    .email({ message: "Correo de usuario no válido" }),
  password: z.string().max(500).optional().default(""),
  remitente_nombre: z.string().trim().max(255).optional().default(""),
  remitente_correo: z
    .string()
    .trim()
    .toLowerCase()
    .max(255)
    .refine((value) => value === "" || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value), {
      message: "El correo del remitente no es válido",
    })
    .optional()
    .default(""),
});
