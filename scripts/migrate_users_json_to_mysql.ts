import dotenv from "dotenv";
import mysql from "mysql2/promise";
import type { RowDataPacket } from "mysql2";
import fs from "node:fs/promises";
import path from "node:path";

// One-time migration: app/data/users.json -> MySQL users table
// Stores password_hash as "salt:hash" to preserve your current scrypt scheme.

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

type UsersJson = {
  users?: Array<{
    username?: string;
    passwordHash?: string;
    salt?: string;
  }>;
};

async function main() {
  const host = getEnv("DB_HOST") ?? "127.0.0.1";
  const port = Number(getEnv("DB_PORT") ?? "3306");
  const user = getEnv("DB_USER") ?? "root";
  const password = getEnv("DB_PASSWORD") ?? "";
  const database = getEnv("DB_NAME") ?? "";
  const ssl = parseBool(getEnv("DB_SSL"));

  if (!database) throw new Error("Missing DB_NAME");
  if (!password) throw new Error("Missing DB_PASSWORD");

  const usersFile = path.join(process.cwd(), "app", "data", "users.json");
  const raw = await fs.readFile(usersFile, "utf8");
  const parsed = JSON.parse(raw) as UsersJson;
  const users = Array.isArray(parsed.users) ? parsed.users : [];

  console.log(`Loaded ${users.length} users from users.json`);

  const connection = await mysql.createConnection({
    host,
    port,
    user,
    password,
    database,
    charset: "utf8mb4",
    ssl: ssl ? { rejectUnauthorized: false } : undefined,
  });

  try {
    let inserted = 0;
    let skipped = 0;
    let bad = 0;

    for (const u of users) {
      const username = (u.username ?? "").trim();
      const salt = (u.salt ?? "").trim();
      const hash = (u.passwordHash ?? "").trim();

      if (!username || !salt || !hash) {
        bad += 1;
        continue;
      }

      const [existsRows] = await connection.execute<
        Array<RowDataPacket & { user_id: number }>
      >(
        "SELECT user_id FROM users WHERE username = ? LIMIT 1",
        [username],
      );

      if (existsRows.length > 0) {
        skipped += 1;
        continue;
      }

      const passwordHash = `${salt}:${hash}`;
      await connection.execute(
        "INSERT INTO users (username, password_hash) VALUES (?, ?)",
        [username, passwordHash],
      );
      inserted += 1;
    }

    console.log({ inserted, skipped, bad });
    console.log("Done.");
  } finally {
    await connection.end();
  }
}

main().catch((err) => {
  console.error("ERROR:", err instanceof Error ? err.message : err);
  process.exitCode = 1;
});
