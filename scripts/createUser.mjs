// Uso: node scripts/createUser.mjs [correo] [password]
// Crea o actualiza un usuario con la contraseña indicada (por defecto user1@gmail.com).
import "dotenv/config";
import bcrypt from "bcryptjs";
import { assertDbConfig, pool } from "../src/db.js";

const [rawCorreo = "user1@gmail.com", password = "user124124#"] =
  process.argv.slice(2);

if (!rawCorreo || !password) {
  console.error("Uso: node scripts/createUser.mjs <correo> <password>");
  process.exit(1);
}

try {
  assertDbConfig();
} catch (err) {
  console.error(err.message);
  process.exit(1);
}

const correo = rawCorreo.trim().toLowerCase();

try {
  const passwordCrypted = await bcrypt.hash(password, 10);

  const { rows } = await pool.query(
    `INSERT INTO usuarios (correoregistro, password)
     VALUES ($1, $2)
     ON CONFLICT (correoregistro)
     DO UPDATE SET password = EXCLUDED.password, token_version = usuarios.token_version + 1
     RETURNING idusuario, correoregistro`,
    [correo, passwordCrypted]
  );

  console.log("Usuario listo:", rows[0]);
} catch (error) {
  console.error("Error al crear/actualizar el usuario:", error.message);
  process.exitCode = 1;
} finally {
  await pool.end();
}
