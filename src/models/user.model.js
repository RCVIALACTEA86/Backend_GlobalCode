// Modelo de datos de la tabla "usuarios" (BD PostgreSQL)
// Nota: PostgreSQL convierte los identificadores sin comillas a minúsculas.
// Tabla esperada:
//   idusuario        SERIAL PRIMARY KEY
//   nombres          VARCHAR(120)
//   apellidos        VARCHAR(120)
//   correoregistro   VARCHAR(255) UNIQUE
//   password         VARCHAR(255)
//   token_version    INTEGER NOT NULL DEFAULT 0
//   creado_en        TIMESTAMP NOT NULL DEFAULT now()
