// Uso: node scripts/setPassword.mjs <correoRegistro> <nuevaPassword>
import "dotenv/config";
import bcrypt from "bcryptjs";
import { assertDbConfig, pool } from "../src/db.js";

const [rawCorreo, nuevaPassword] = process.argv.slice(2);
const correoRegistro = rawCorreo?.trim().toLowerCase();

if (!correoRegistro || !nuevaPassword) {
  console.error(
    "Uso: node scripts/setPassword.mjs <correoRegistro> <nuevaPassword>"
  );
  process.exit(1);
}

try {
  assertDbConfig();
} catch (err) {
  console.error(err.message);
  process.exit(1);
}

try {
  const passwordCrypted = await bcrypt.hash(nuevaPassword, 10);

  const result = await pool.query(
    "UPDATE usuarios SET password=$1, token_version = token_version + 1 WHERE correoRegistro=$2 RETURNING idUsuario, correoRegistro",
    [passwordCrypted, correoRegistro]
  );

  if (result.rows.length === 0) {
    console.error(`No existe un usuario con correo ${correoRegistro}`);
    process.exit(1);
  }

  console.log("Contraseña actualizada:", result.rows[0]);
} catch (error) {
  console.error("Error:", error.message);
  process.exit(1);
} finally {
  await pool.end();
}
