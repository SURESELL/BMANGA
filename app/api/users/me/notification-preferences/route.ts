import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { resolveNotificationPreferences } from "@/lib/notification-preferences";

const categorySchema = z.object({
  incidents: z.boolean(),
  risks: z.boolean(),
  deadlines: z.boolean(),
  reports: z.boolean(),
});

const preferencesSchema = z.object({
  email: categorySchema,
  inapp: categorySchema,
});

export async function GET() {
  const session = await auth();
  if (!session?.user?.id) return NextResponse.json({ error: "Non autorisé" }, { status: 401 });

  const user = await db.user.findUnique({ where: { id: session.user.id }, select: { notificationPreferences: true } });
  return NextResponse.json(resolveNotificationPreferences(user?.notificationPreferences));
}

export async function PATCH(req: NextRequest) {
  const session = await auth();
  if (!session?.user?.id) return NextResponse.json({ error: "Non autorisé" }, { status: 401 });

  const body = await req.json().catch(() => null);
  const parsed = preferencesSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Données invalides", details: parsed.error.flatten() }, { status: 400 });

  await db.user.update({
    where: { id: session.user.id },
    data: { notificationPreferences: parsed.data },
  });

  return NextResponse.json(parsed.data);
}
