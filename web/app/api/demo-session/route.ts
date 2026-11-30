import { NextResponse } from "next/server";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { sessionCookie } from "@/lib/server";
export async function POST() {
  try {
    const { token } = JSON.parse(
      readFileSync(
        resolve(process.cwd(), "../runtime/local-secrets.json"),
        "utf8",
      ),
    );
    const response = NextResponse.json({ ready: true });
    response.cookies.set(sessionCookie(token, false));
    return response;
  } catch {
    return NextResponse.json(
      { detail: "시연 서버를 먼저 실행해 주세요." },
      { status: 503 },
    );
  }
}
