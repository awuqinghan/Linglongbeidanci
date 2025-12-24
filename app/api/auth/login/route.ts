import { NextResponse } from "next/server";
import { verifyUserMysql } from "@/app/data/users-auth-mysql";

export const runtime = "nodejs";

function isValidUsername(username: unknown): username is string {
  return (
    typeof username === "string" &&
    username.length >= 1 &&
    username.length <= 20 &&
    /^[a-zA-Z0-9_-]+$/.test(username)
  );
}

function isValidPassword(password: unknown): password is string {
  return typeof password === "string" && password.length >= 1 && password.length <= 128;
}

export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as unknown;
  const username = (body as { username?: unknown } | null)?.username;
  const password = (body as { password?: unknown } | null)?.password;

  if (!isValidUsername(username) || !isValidPassword(password)) {
    return NextResponse.json(
      { ok: false, code: "BAD_REQUEST" },
      { status: 400 },
    );
  }

  const result = await verifyUserMysql(username, password);
  if (result === "not_found") {
    return NextResponse.json({ ok: false, code: "NOT_FOUND" }, { status: 404 });
  }
  if (result === "bad_password") {
    return NextResponse.json(
      { ok: false, code: "BAD_CREDENTIALS" },
      { status: 401 },
    );
  }

  return NextResponse.json({ ok: true });
}
