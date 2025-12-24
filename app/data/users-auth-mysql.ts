import "server-only";

import crypto from "node:crypto";

import type { RowDataPacket } from "mysql2";

import { getMysqlPool } from "@/app/lib/mysql";

export type VerifyResult = "ok" | "not_found" | "bad_password";
export type AddResult = "added" | "exists";

function hashPassword(password: string, saltHex: string): string {
  const buf = crypto.scryptSync(password, saltHex, 32);
  return buf.toString("hex");
}

function encodePasswordHash(saltHex: string, hashHex: string): string {
  return `${saltHex}:${hashHex}`;
}

function decodePasswordHash(stored: string): { saltHex: string; hashHex: string } | null {
  const idx = stored.indexOf(":");
  if (idx <= 0) return null;
  const saltHex = stored.slice(0, idx);
  const hashHex = stored.slice(idx + 1);
  if (!saltHex || !hashHex) return null;
  return { saltHex, hashHex };
}

export async function verifyUserMysql(
  username: string,
  password: string,
): Promise<VerifyResult> {
  const pool = getMysqlPool();
  const [rows] = await pool.execute<Array<RowDataPacket & { password_hash: string }>>(
    "SELECT password_hash FROM users WHERE username = ? ORDER BY user_id DESC LIMIT 1",
    [username],
  );

  const row = rows[0];
  if (!row) return "not_found";

  const decoded = decodePasswordHash(row.password_hash);
  if (!decoded) return "bad_password";

  const expected = Buffer.from(decoded.hashHex, "hex");
  const actual = Buffer.from(hashPassword(password, decoded.saltHex), "hex");

  // timingSafeEqual requires same length.
  if (expected.length !== actual.length) return "bad_password";

  return crypto.timingSafeEqual(expected, actual) ? "ok" : "bad_password";
}

export async function addUserMysql(
  username: string,
  password: string,
): Promise<AddResult> {
  const pool = getMysqlPool();

  const [existsRows] = await pool.execute<Array<RowDataPacket & { user_id: number }>>(
    "SELECT user_id FROM users WHERE username = ? LIMIT 1",
    [username],
  );
  if (existsRows.length > 0) return "exists";

  const saltHex = crypto.randomBytes(16).toString("hex");
  const hashHex = hashPassword(password, saltHex);
  const passwordHash = encodePasswordHash(saltHex, hashHex);

  await pool.execute(
    "INSERT INTO users (username, password_hash) VALUES (?, ?)",
    [username, passwordHash],
  );

  return "added";
}
