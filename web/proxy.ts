import { NextResponse, type NextRequest } from "next/server";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
export function proxy(request: NextRequest) {
  const response = NextResponse.next();
  if (!request.cookies.has("safelink_demo_session")) {
    try {
      const { token } = JSON.parse(
        readFileSync(
          resolve(process.cwd(), "../runtime/local-secrets.json"),
          "utf8",
        ),
      );
      response.cookies.set("safelink_demo_session", token, {
        httpOnly: true,
        sameSite: "strict",
        path: "/",
      });
    } catch {}
  }
  return response;
}
export const config = { matcher: ["/admin/:path*"] };
