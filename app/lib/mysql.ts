import "server-only";

import mysql from "mysql2/promise";

function getEnv(name: string): string | undefined {
  const v = process.env[name];
  return v && v.trim().length > 0 ? v.trim() : undefined;
}

function parseBool(v: string | undefined): boolean {
  if (!v) return false;
  return ["1", "true", "yes", "on"].includes(v.toLowerCase());
}

let pool: mysql.Pool | null = null;

export function getMysqlPool(): mysql.Pool {
  if (pool) return pool;

  const host = getEnv("DB_HOST") ?? "127.0.0.1";
  const port = Number(getEnv("DB_PORT") ?? "3306");
  const user = getEnv("DB_USER") ?? "root";
  const password = getEnv("DB_PASSWORD") ?? "";
  const database = getEnv("DB_NAME") ?? "";
  const ssl = parseBool(getEnv("DB_SSL"));

  if (!database) {
    throw new Error("Missing DB_NAME");
  }

  pool = mysql.createPool({
    host,
    port,
    user,
    password,
    database,
    charset: "utf8mb4",
    waitForConnections: true,
    connectionLimit: 10,
    queueLimit: 0,
    ssl: ssl ? { rejectUnauthorized: false } : undefined,
  });

  return pool;
}
