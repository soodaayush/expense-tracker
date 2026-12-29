// One-off schema runner. Same script/env vars point at the local Docker SQL Server
// and at the real Azure SQL Database — run manually (`npm run db:migrate`), never
// wired into CI, since automatic unreviewed DDL execution on every push is riskier
// than the convenience is worth at this scale.
const fs = require("node:fs");
const path = require("node:path");
const sql = require("mssql");

function requireEnv(name) {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set`);
  return value;
}

// Only ever create databases locally. On Azure a plain CREATE DATABASE makes a paid one, so a typo
// in SQL_DATABASE could start billing, and the free tier can't be applied afterwards.
const LOCAL_SERVERS = new Set(["localhost", "127.0.0.1", "::1"]);

function isLocalServer(server) {
  return LOCAL_SERVERS.has(server.trim().toLowerCase());
}

const DB_NAME_RE = /^[A-Za-z0-9_-]+$/;

async function ensureLocalDatabase(baseConfig, database) {
  console.log(`Ensuring database "${database}" exists on ${baseConfig.server}:${baseConfig.port}...`);
  const masterPool = await sql.connect({ ...baseConfig, database: "master" });
  try {
    // Just attempt it and treat "already exists" (1801) as success.
    await masterPool.request().batch(`CREATE DATABASE [${database}];`);
  } catch (err) {
    if (err.number !== 1801) throw err;
  }
  await masterPool.close();
}

async function main() {
  const server = requireEnv("SQL_SERVER");
  const port = Number(process.env.SQL_PORT ?? 1433);
  const database = requireEnv("SQL_DATABASE");
  const user = requireEnv("SQL_USER");
  const password = requireEnv("SQL_PASSWORD");
  const trustServerCertificate = process.env.SQL_TRUST_SERVER_CERT === "true";

  if (!DB_NAME_RE.test(database)) {
    throw new Error(`SQL_DATABASE "${database}" has unexpected characters — refusing to interpolate into DDL`);
  }

  const baseConfig = {
    server,
    port,
    user,
    password,
    options: { encrypt: true, trustServerCertificate },
    connectionTimeout: 30000,
    requestTimeout: 30000,
  };

  if (isLocalServer(server)) await ensureLocalDatabase(baseConfig, database);

  console.log(`Applying schema to "${database}"...`);
  let pool;
  try {
    pool = await sql.connect({ ...baseConfig, database });
  } catch (err) {
    if (isLocalServer(server)) throw err;
    throw new Error(
      `Couldn't open database "${database}" on ${server}: ${err.message}\n` +
        "This script doesn't create databases on Azure. If it doesn't exist yet, create it in the Azure Portal " +
        "with the free tier applied, then run this again. If it does exist, check the name, the login and the " +
        "server's firewall, or wait a minute in case it was paused."
    );
  }
  const schemaPath = path.join(__dirname, "schema.sql");
  const schemaText = fs.readFileSync(schemaPath, "utf8");
  const batches = schemaText.split(/^\s*GO\s*$/m).map((b) => b.trim()).filter(Boolean);

  for (const batch of batches) {
    await pool.request().batch(batch);
  }
  await pool.close();

  console.log(`Schema applied (${batches.length} batches).`);
}

module.exports = { isLocalServer };

if (require.main === module) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
