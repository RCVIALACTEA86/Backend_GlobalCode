import "dotenv/config";
import bcrypt from "bcryptjs";
import { assertDbConfig, pool } from "../src/db.js";

try {
  assertDbConfig();
} catch (err) {
  console.error(err.message);
  process.exit(1);
}

const ddl = `
CREATE TABLE IF NOT EXISTS usuarios (
  idusuario       SERIAL PRIMARY KEY,
  nombres         VARCHAR(120),
  apellidos       VARCHAR(120),
  correoregistro  VARCHAR(255) NOT NULL UNIQUE,
  password        VARCHAR(255) NOT NULL,
  rol             VARCHAR(20) NOT NULL DEFAULT 'usuario',
  token_version   INTEGER NOT NULL DEFAULT 0,
  test_enviado    BOOLEAN NOT NULL DEFAULT false,
  creado_en       TIMESTAMP NOT NULL DEFAULT now()
);

-- Rol del usuario: usuario | admin | superadmin
ALTER TABLE usuarios
  ADD COLUMN IF NOT EXISTS rol VARCHAR(20) NOT NULL DEFAULT 'usuario';

-- Datos personales del usuario (nullable para no romper usuarios existentes)
ALTER TABLE usuarios
  ADD COLUMN IF NOT EXISTS nombres VARCHAR(120);
ALTER TABLE usuarios
  ADD COLUMN IF NOT EXISTS apellidos VARCHAR(120);

-- Versión de token: permite invalidar sesiones activas al cambiar la contraseña
ALTER TABLE usuarios
  ADD COLUMN IF NOT EXISTS token_version INTEGER NOT NULL DEFAULT 0;

-- Bloqueo tras enviar la petición de test
ALTER TABLE usuarios
  ADD COLUMN IF NOT EXISTS test_enviado BOOLEAN NOT NULL DEFAULT false;

-- Pasarela de pago (Stripe): plan, suscripción y créditos de petición única
ALTER TABLE usuarios
  ADD COLUMN IF NOT EXISTS plan VARCHAR(20) NOT NULL DEFAULT 'free';
ALTER TABLE usuarios ALTER COLUMN plan SET DEFAULT 'free';
ALTER TABLE usuarios
  ADD COLUMN IF NOT EXISTS subscription_status VARCHAR(30);
ALTER TABLE usuarios
  ADD COLUMN IF NOT EXISTS stripe_customer_id VARCHAR(255);
ALTER TABLE usuarios
  ADD COLUMN IF NOT EXISTS stripe_subscription_id VARCHAR(255);
ALTER TABLE usuarios
  ADD COLUMN IF NOT EXISTS current_period_end TIMESTAMPTZ;
ALTER TABLE usuarios
  ADD COLUMN IF NOT EXISTS test_creditos INTEGER NOT NULL DEFAULT 0;

-- Plan de pago único: acceso ilimitado durante 24 h desde el pago.
ALTER TABLE usuarios
  ADD COLUMN IF NOT EXISTS acceso_unico_hasta TIMESTAMPTZ;

-- Vigencia de la documentación del test: al descargarla se inician 120 h (5 días)
-- para completar el proceso; al vencer se bloquean las peticiones.
ALTER TABLE usuarios
  ADD COLUMN IF NOT EXISTS documentacion_descargada_en TIMESTAMPTZ;

-- Sección "Documentación & Perfiles": el administrador la habilita por usuario.
ALTER TABLE usuarios
  ADD COLUMN IF NOT EXISTS perfiles_habilitado BOOLEAN NOT NULL DEFAULT false;

-- Índice para resolver eventos de Stripe por cliente (filtro de webhook).
CREATE INDEX IF NOT EXISTS idx_usuarios_stripe_customer
  ON usuarios (stripe_customer_id);

-- Registro de pagos (pago único e invoices de suscripción)
CREATE TABLE IF NOT EXISTS pagos (
  idpago                   SERIAL PRIMARY KEY,
  idusuario                INTEGER NOT NULL REFERENCES usuarios(idusuario) ON DELETE CASCADE,
  stripe_customer_id       VARCHAR(255),
  stripe_subscription_id   VARCHAR(255),
  stripe_payment_intent_id VARCHAR(255),
  monto                    NUMERIC(12,2),
  moneda                   VARCHAR(3) DEFAULT 'MXN',
  estado                   VARCHAR(50) NOT NULL DEFAULT 'pending',
  metadata                 JSONB DEFAULT '{}'::jsonb,
  creado_en                TIMESTAMPTZ NOT NULL DEFAULT now(),
  actualizado_en           TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_pagos_idusuario ON pagos(idusuario);

-- Eventos de Stripe procesados (idempotencia del webhook)
CREATE TABLE IF NOT EXISTS stripe_eventos (
  id              SERIAL PRIMARY KEY,
  stripe_event_id VARCHAR(255) NOT NULL UNIQUE,
  tipo            VARCHAR(100) NOT NULL,
  procesado_en    TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Proyectos (backend/proyecto completo) cargados por el usuario
CREATE TABLE IF NOT EXISTS proyectos (
  idproyecto      SERIAL PRIMARY KEY,
  idusuario       INTEGER NOT NULL REFERENCES usuarios(idusuario) ON DELETE CASCADE,
  tipo            VARCHAR(20) NOT NULL DEFAULT 'backend',
  nombre_archivo  VARCHAR(255) NOT NULL,
  mimetype        VARCHAR(120),
  tamano          INTEGER NOT NULL,
  contenido       BYTEA NOT NULL,
  creado_en       TIMESTAMP NOT NULL DEFAULT now()
);

-- Agrega la columna tipo a instalaciones existentes
ALTER TABLE proyectos
  ADD COLUMN IF NOT EXISTS tipo VARCHAR(20) NOT NULL DEFAULT 'backend';

-- Deja un solo archivo por usuario y tipo (el más reciente)
DELETE FROM proyectos p
USING proyectos q
WHERE p.idusuario = q.idusuario
  AND p.tipo = q.tipo
  AND p.idproyecto < q.idproyecto;

-- Un archivo por usuario y tipo (backend / frontend / readme)
CREATE UNIQUE INDEX IF NOT EXISTS idx_proyectos_usuario_tipo
  ON proyectos (idusuario, tipo);

CREATE INDEX IF NOT EXISTS idx_proyectos_usuario
  ON proyectos (idusuario, creado_en DESC);

-- Empresas (validación del folio al enviar la petición de test)
CREATE TABLE IF NOT EXISTS empresas (
  folio           CHAR(12) PRIMARY KEY,
  nombre_empresa  VARCHAR(255) NOT NULL,
  tipo_empresa    VARCHAR(255) NOT NULL,
  estatus         VARCHAR(30) NOT NULL DEFAULT 'activo',
  creado_en       TIMESTAMP NOT NULL DEFAULT now()
);

-- Estatus para instalaciones existentes sin la columna.
ALTER TABLE empresas
  ADD COLUMN IF NOT EXISTS estatus VARCHAR(30) NOT NULL DEFAULT 'activo';

-- Los folios pasan de 10 a 12 caracteres (letras mayúsculas y números).
ALTER TABLE empresas ALTER COLUMN folio TYPE CHAR(12);
UPDATE empresas SET folio = 'EMPSET353535' WHERE folio = 'EMPSET3535';

INSERT INTO empresas (folio, nombre_empresa, tipo_empresa)
VALUES ('EMPSET353535', 'Servicios Etronic', 'Tecnologías Informáticas')
ON CONFLICT (folio) DO NOTHING;

-- Folios de acceso (validación del aspirante al enviar la petición de test)
CREATE TABLE IF NOT EXISTS accesos (
  id                    SERIAL PRIMARY KEY,
  nombres_aspirante     VARCHAR(255) NOT NULL,
  apellidos_aspirante   VARCHAR(255) NOT NULL,
  correo_aspirante      VARCHAR(180),
  folio                 CHAR(12) NOT NULL UNIQUE,
  fecha                 TIMESTAMP NOT NULL DEFAULT now(),
  estatus               VARCHAR(30) NOT NULL DEFAULT 'activo'
);

ALTER TABLE accesos ALTER COLUMN folio TYPE CHAR(12);
UPDATE accesos SET folio = 'ACCESO000001' WHERE folio = 'ACCESO0001';

-- Correo del aspirante anclado al folio (instalaciones existentes).
ALTER TABLE accesos
  ADD COLUMN IF NOT EXISTS correo_aspirante VARCHAR(180);

INSERT INTO accesos (nombres_aspirante, apellidos_aspirante, folio, estatus)
VALUES ('Aspirante', 'Prueba', 'ACCESO000001', 'activo')
ON CONFLICT (folio) DO NOTHING;

-- Documentación & Perfiles: un solo archivo .zip/.rar por usuario con sus
-- documentos escaneados (CURP, INE, estudios y comprobante de domicilio).
CREATE TABLE IF NOT EXISTS perfiles (
  idperfil        SERIAL PRIMARY KEY,
  idusuario       INTEGER NOT NULL UNIQUE REFERENCES usuarios(idusuario) ON DELETE CASCADE,
  nombre_archivo  VARCHAR(255) NOT NULL,
  mimetype        VARCHAR(120),
  tamano          INTEGER NOT NULL,
  contenido       BYTEA NOT NULL,
  creado_en       TIMESTAMPTZ NOT NULL DEFAULT now(),
  actualizado_en  TIMESTAMPTZ NOT NULL DEFAULT now()
);
`;

// Cuenta superadministrador inicial (credenciales configurables por entorno).
const superadminCorreo = (
  process.env.SUPERADMIN_EMAIL || "adminGlobalCode27@gmail.com"
)
  .trim()
  .toLowerCase();
const superadminPassword =
  process.env.SUPERADMIN_PASSWORD || "adminGlobCode27#86$";

try {
  await pool.query(ddl);
  console.log("Esquema creado/verificado correctamente.");

  const superadminHash = await bcrypt.hash(superadminPassword, 10);
  await pool.query(
    `INSERT INTO usuarios (nombres, apellidos, correoregistro, password, rol)
     VALUES ($1, $2, $3, $4, 'superadmin')
     ON CONFLICT (correoregistro)
     DO UPDATE SET password = EXCLUDED.password, rol = 'superadmin'`,
    ["Admin", "GlobalCode", superadminCorreo, superadminHash]
  );
  console.log("Superadministrador asegurado:", superadminCorreo);

  const { rows } = await pool.query(
    "SELECT tablename FROM pg_tables WHERE schemaname='public' ORDER BY tablename"
  );
  console.log("Tablas en public:", rows.map((r) => r.tablename).join(", "));
} catch (err) {
  console.error("Error al crear el esquema:", err.message);
  process.exitCode = 1;
} finally {
  await pool.end();
}
