// Consulta la BD desde la terminal.
// Uso:
//   node scripts/dbQuery.mjs                              -> lista tablas y cantidad de filas
//   node scripts/dbQuery.mjs "SELECT * FROM usuarios"     -> ejecuta un SQL y muestra el resultado
import "dotenv/config";
import { assertDbConfig, pool } from "../src/db.js";

try {
  assertDbConfig();
} catch (err) {
  console.error(err.message);
  process.exit(1);
}

const sql = process.argv.slice(2).join(" ").trim();

const listTables = `
  SELECT
    table_name AS tabla,
    (xpath('/row/cnt/text()',
      query_to_xml(format('SELECT count(*) AS cnt FROM %I.%I', table_schema, table_name),
        false, true, '')))[1]::text::int AS filas
  FROM information_schema.tables
  WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
  ORDER BY table_name;
`;

try {
  const result = sql
    ? await pool.query(sql)
    : await pool.query(listTables);
  console.table(result.rows);
  console.log(`\n${result.rowCount} fila(s).`);
} catch (err) {
  console.error("Error:", err.message);
  process.exitCode = 1;
} finally {
  await pool.end();
}
