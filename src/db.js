// Conexión centralizada a BD PostgreSQL (credenciales desde variables de entorno)
import pg from "pg";

const { Pool } = pg;

const isLocalHost = (target = "") => /(localhost|127\.0\.0\.1)/i.test(target);

const resolveSsl = (targetHostOrUrl) => {
  if (process.env.DB_SSL === "false") return false;
  if (process.env.DB_SSL === "true") return { rejectUnauthorized: false };
  if (process.env.DATABASE_URL) {
    return isLocalHost(targetHostOrUrl) ? false : { rejectUnauthorized: false };
  }
  return process.env.NODE_ENV === "production"
    ? { rejectUnauthorized: false }
    : false;
};

export function assertDbConfig() {
  if (!process.env.DATABASE_URL && !process.env.DB_USER) {
    throw new Error(
      "Falta configuración de BD. Define DATABASE_URL o las variables DB_HOST/DB_USER/DB_PASSWORD/DB_NAME."
    );
  }
}

export function createPool() {
  if (process.env.DATABASE_URL) {
    return new Pool({
      connectionString: process.env.DATABASE_URL,
      ssl: resolveSsl(process.env.DATABASE_URL),
    });
  }

  return new Pool({
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT) || 5432,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME,
    ssl: resolveSsl(process.env.DB_HOST),
  });
}

export const pool = createPool();
