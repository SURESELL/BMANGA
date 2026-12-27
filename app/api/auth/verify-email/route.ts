import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { verifyEmailVerificationToken } from "@/lib/email-verification";
import { checkRateLimit } from "@/lib/rate-limit";

function redirectTo(req: NextRequest, status: "ok" | "invalid"): NextResponse {
  const url = new URL("/login", req.url);
  url.searchParams.set("verified", status === "ok" ? "1" : "0");
  return NextResponse.redirect(url, { status: 303 });
}

export async function GET(req: NextRequest) {
  const token = req.nextUrl.searchParams.get("token");
  if (!token) return redirectTo(req, "invalid");

  const rl = await checkRateLimit(`verify-email:${token.slice(0, 24)}`, 10, 15 * 60 * 1000);
  if (!rl.allowed) return redirectTo(req, "invalid");

  const userId = verifyEmailVerificationToken(token);
  if (!userId) return redirectTo(req, "invalid");

  const user = await db.user.findUnique({ where: { id: userId }, select: { deletedAt: true } });
  if (!user || user.deletedAt) return redirectTo(req, "invalid");

  // Idempotent : cliquer deux fois sur le même lien ne doit pas échouer.
  await db.user.update({ where: { id: userId }, data: { emailVerified: new Date() } });

  return redirectTo(req, "ok");
}
