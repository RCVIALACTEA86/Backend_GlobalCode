// Uso: node scripts/createDatabase.mjs
// Crea la base de datos configurada en DB_NAME si no existe (conecta a la BD "postgres").
import "dotenv/config";
import pg from "pg";

const { Client } = pg;

const database = process.env.DB_NAME || "globalcode_bd";
const adminDatabase = process.env.DB_ADMIN_NAME || "postgres";

if (process.env.DATABASE_URL) {
  console.log(
    "DATABASE_URL está definido; crea la base desde tu proveedor y omite este script."
  );
  process.exit(0);
}

if (!process.env.DB_USER) {
  console.error("Falta DB_USER en Backend/.env.");
  process.exit(1);
}

const isLocalHost = /(localhost|127\.0\.0\.1)/i.test(process.env.DB_HOST || "");

const client = new Client({
  host: process.env.DB_HOST,
  port: Number(process.env.DB_PORT) || 5432,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: adminDatabase,
  ssl: isLocalHost ? false : { rejectUnauthorized: false },
});

try {
  await client.connect();

  const { rowCount } = await client.query(
    "SELECT 1 FROM pg_database WHERE datname = $1",
    [database]
  );

  if (rowCount === 0) {
    const safeName = `"${database.replace(/"/g, '""')}"`;
    await client.query(`CREATE DATABASE ${safeName}`);
    console.log(`Base de datos creada: ${database}`);
  } else {
    console.log(`La base de datos ya existe: ${database}`);
  }
} catch (error) {
  console.error("Error al crear la base de datos:", error.message);
  process.exitCode = 1;
} finally {
  await client.end();
}
