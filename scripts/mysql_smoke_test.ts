import dotenv from "dotenv";
import mysql from "mysql2/promise";

// Next.js 会自动加载 .env.local，但独立的 tsx 脚本不会。
// 这里显式加载，保证 `pnpm db:smoke` 能读到 DB_*。
dotenv.config({ path: ".env.local" });

function getEnv(name: string, fallback?: string): string | undefined {
  const v = process.env[name];
  if (v === undefined || v === null) return fallback;
  const trimmed = String(v).trim();
  return trimmed.length ? trimmed : fallback;
}

function parseBool(v: string | undefined): boolean {
  if (!v) return false;
  return ["1", "true", "yes", "on"].includes(v.toLowerCase());
}

function maskHost(host: string): string {
  // avoid printing a full IP in logs
  const parts = host.split(".");
  if (parts.length === 4) return `${parts[0]}.${parts[1]}.***.***`;
  return host;
}

async function main() {
  const host = getEnv("DB_HOST") ?? "192.144.174.114";
  const port = Number(getEnv("DB_PORT") ?? "3306");
  const user = getEnv("DB_USER") ?? "recite";
  const password = getEnv("DB_PASSWORD");
  const database = getEnv("DB_NAME") ?? "recite";
  const ssl = parseBool(getEnv("DB_SSL"));

  if (!password) {
    throw new Error(
      "Missing DB_PASSWORD. Run with env: DB_PASSWORD=*** (and optionally DB_HOST/DB_PORT/DB_USER/DB_NAME).",
    );
  }

  console.log("Connecting to MySQL...", {
    host: maskHost(host),
    port,
    user,
    database,
    ssl,
  });

  const connection = await mysql.createConnection({
    host,
    port,
    user,
    password,
    database,
    charset: "utf8mb4",
    // Some hosted MySQL requires TLS but doesn't provide CA bundle in demo setups.
    // mysql2 accepts an object here; we keep it minimal.
    ssl: ssl ? { rejectUnauthorized: false } : undefined,
  });

  try {
    const [nowRows] = await connection.query<mysql.RowDataPacket[]>(
      "SELECT NOW() AS now_time, CURRENT_USER() AS current_user_name, DATABASE() AS current_db",
    );
    console.log("Server info:", nowRows[0]);

    const [tableRows] = await connection.query<mysql.RowDataPacket[]>(
      "SHOW TABLES",
    );
    console.log(
      `Tables (${tableRows.length}):`,
      tableRows.map((r) => Object.values(r)[0]).join(", "),
    );

    const [userCountRows] = await connection.query<mysql.RowDataPacket[]>(
      "SELECT COUNT(*) AS cnt FROM users",
    );
    console.log("users count:", userCountRows[0]?.cnt);

    const [sampleUsers] = await connection.query<mysql.RowDataPacket[]>(
      "SELECT user_id, username, email, phone, created_at FROM users ORDER BY user_id DESC LIMIT 3",
    );
    console.log("latest 3 users:", sampleUsers);

    const doWrite = parseBool(getEnv("DO_WRITE"));
    if (!doWrite) {
      console.log("DO_WRITE is false; skipping write test.");
      return;
    }

    console.log("Running write test in a transaction (will ROLLBACK)...");
    await connection.beginTransaction();

    const testUsername = `smoke_${Date.now()}`;

    const [insertRes] = await connection.execute<mysql.ResultSetHeader>(
      "INSERT INTO users (username, email, phone, country_code, password_hash) VALUES (?, ?, ?, ?, ?)",
      [testUsername, `${testUsername}@example.com`, "", "86", ""],
    );

    console.log("inserted user_id:", insertRes.insertId);

    const [selectRes] = await connection.query<mysql.RowDataPacket[]>(
      "SELECT user_id, username, email FROM users WHERE user_id = ?",
      [insertRes.insertId],
    );
    console.log("selected inserted row:", selectRes[0]);

    await connection.rollback();
    console.log("Rollback done. (Note: AUTO_INCREMENT may still advance; this is normal.)");
  } finally {
    await connection.end();
  }
}

main().catch((err) => {
  console.error("ERROR:", err instanceof Error ? err.message : err);
  process.exitCode = 1;
});
